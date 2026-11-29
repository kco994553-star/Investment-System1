"""Static checks of .github/workflows/sec-issuer-sic.yml and its collector (plain text; CI has no YAML parser).

Trigger: manual dispatch only, default branch only. Permissions: contents: read only. The SEC_USER_AGENT Secret: one
reference, in the collect step only. No shell HTTP client, no redirect following, no Pages, release, push or commit.
Output: one short-lived artifact holding exactly issuers.ndjson and manifest.json (never the SEC bundle). Log lines:
the collector prints only through its fixed SEC_ISSUER_SIC formats.
"""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
WORKFLOW = (ROOT.parent / '.github/workflows/sec-issuer-sic.yml').read_text()
TOOL = (ROOT / 'tools/sec_issuer_sic.py').read_text()
PROVIDER = (ROOT / 'src/investment_system/providers/sec_issuer_sic.py').read_text()
CODE = '\n'.join(line for line in WORKFLOW.splitlines() if not line.lstrip().startswith('#'))


def steps():
    body = CODE.split('\n    steps:\n', 1)[1]
    return [step.rstrip() for step in ('\n' + body).split('\n      - ')[1:]]


def step_named(prefix):
    found = [s for s in steps() if s.startswith('name: ' + prefix)]
    assert len(found) == 1, prefix
    return found[0]


def test_manual_dispatch_on_the_default_branch_only():
    assert CODE.split('\non:\n', 1)[1].split('\npermissions:', 1)[0] == '  workflow_dispatch:'
    for word in ('schedule', 'cron', 'push:', 'pull_request', 'workflow_run', 'repository_dispatch', 'inputs:'):
        assert word not in CODE, word
    assert CODE.count("if: github.ref == format('refs/heads/{0}', github.event.repository.default_branch)") == 1
    jobs = re.findall(r'(?m)^  ([A-Za-z0-9_-]+):\n', CODE.split('\njobs:\n', 1)[1])
    assert jobs == ['collect']
    assert re.search(r'(?m)^    timeout-minutes: [0-9]+$', CODE)
    assert 'cancel-in-progress: false' in CODE


def test_permissions_are_contents_read_only():
    assert 'permissions:\n  contents: read\njobs:' in CODE or 'permissions:\n  contents: read\nconcurrency:' in CODE
    assert CODE.count('permissions:') == 1 and 'write' not in CODE and 'id-token' not in CODE
    assert 'persist-credentials: false' in CODE
    assert 'github.token' not in CODE and 'GITHUB_TOKEN' not in CODE


def test_the_user_agent_secret_is_held_by_the_collect_step_only():
    assert re.findall(r'secrets\.[A-Za-z0-9_]+', CODE) == ['secrets.SEC_USER_AGENT']
    collect = step_named('Collect the SEC issuer SIC table')
    assert 'SEC_USER_AGENT: ${{ secrets.SEC_USER_AGENT }}' in collect
    others = [s for s in steps() if s is not collect and s != collect]
    assert all('secrets.' not in s and 'SEC_USER_AGENT' not in s for s in others)
    assert 'python implementation/tools/sec_issuer_sic.py --live --work "$RUNNER_TEMP/sec-issuer-sic-work"' in collect
    assert 'echo' not in collect and 'set -x' not in CODE and 'ACTIONS_STEP_DEBUG' not in CODE


def test_no_shell_http_client_and_the_collector_refuses_redirects():
    for word in ('curl', 'wget', 'gh ', 'Invoke-WebRequest', 'http://', '--location', 'follow'):
        assert word not in CODE, word
    assert 'build_opener(_RejectRedirects(), *self._handlers)' in PROVIDER
    for word in ('urlopen(', 'requests.', 'subprocess', 'HTTPRedirectHandler'):
        assert word not in PROVIDER and word not in TOOL, word
    assert re.findall(r"https://[A-Za-z0-9./_-]+", PROVIDER) == [
        'https://www.sec.gov/Archives/edgar/daily-index/bulkdata/submissions.zip']
    assert 'MAX_ATTEMPTS' not in PROVIDER and 'retry' not in TOOL.split('"""', 2)[2].lower()


def test_one_short_lived_artifact_with_the_table_and_manifest_only():
    upload = step_named('Keep the table and manifest as a short-lived workflow artifact')
    assert 'uses: actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02 # v4.6.2' in upload
    paths = re.findall(r'\$\{\{ runner\.temp \}\}/([^\s]+)', upload)
    assert paths == ['sec-issuer-sic-out/issuers.ndjson', 'sec-issuer-sic-out/manifest.json']
    days = re.findall(r'retention-days: ([0-9]+)', upload)
    assert days and 1 <= int(days[0]) <= 7
    assert CODE.count('upload-artifact') == 1
    for word in ('submissions.zip', 'sec-issuer-sic-work', 'pages', 'deploy', 'release', 'git push', 'git commit',
                 'GITHUB_STEP_SUMMARY', 'cache'):
        assert word not in upload.lower() if word.islower() else word not in upload, word
    for word in ('deploy-pages', 'upload-pages-artifact', 'actions/cache', 'releases', 'git push', 'GITHUB_STEP_SUMMARY'):
        assert word not in CODE, word


def test_collector_prints_only_fixed_lines():
    emits = re.findall(r'\bemit\((.*)', TOOL)
    assert emits and all(e.startswith(("f'{PREFIX} ", 'f"{PREFIX} ', 'line)')) for e in emits), emits
    assert 'print(' not in TOOL.replace('emit=print', '')
    assert 'print(' not in PROVIDER and 'logging' not in PROVIDER and 'stderr' not in TOOL + PROVIDER
    assert "PREFIX = 'SEC_ISSUER_SIC'" in TOOL
    # the stop line carries the fixed code and, for an unexpected error, only the exception type name
    assert "exception={type(error).__name__}'" in TOOL and 'str(error)' not in TOOL and '{error}' not in TOOL
    assert 'environ.get(SEC_USER_AGENT_SLOT' in TOOL and 'del agent' in TOOL


def test_the_hand_over_is_named_by_run_attempt_and_artifact_id_only():
    upload = step_named('Keep the table and manifest as a short-lived workflow artifact')
    assert 'id: upload' in upload
    ident = step_named('Record the run and artifact identifiers')
    assert 'if: always()' in ident and 'secrets.' not in ident
    assert 'RUN_ID: ${{ github.run_id }}' in ident and 'RUN_ATTEMPT: ${{ github.run_attempt }}' in ident
    assert 'ARTIFACT_ID: ${{ steps.upload.outputs.artifact-id }}' in ident
    assert ident.rstrip().endswith('run: python implementation/tools/sec_issuer_sic.py identify')
    assert steps()[-1] is ident or steps()[-1] == ident
