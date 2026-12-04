"""Parent IDs from the common-subindustry/3 dictionary, shared by rank consumers."""

from ..sector_qgv_registry import SECTORS


PARENT_SECTOR = {
    'consumer_products': 'CONSUMER_DISCRETIONARY',
    'consumer_distribution': 'CONSUMER_DISCRETIONARY',
    'dining_leisure': 'CONSUMER_DISCRETIONARY',
    'media_content': 'CONSUMER_DISCRETIONARY',
    'staple_manufacturing': 'CONSUMER_STAPLES',
    'staple_supply': 'CONSUMER_STAPLES',
    'fuel_chain': 'ENERGY',
    'bank_credit': 'FINANCIALS',
    'risk_insurance': 'FINANCIALS',
    'financial_transactions': 'FINANCIALS',
    'property_income': 'FINANCIALS',
    'therapeutics': 'HEALTH_CARE',
    'clinical_equipment': 'HEALTH_CARE',
    'care_delivery': 'HEALTH_CARE',
    'production_equipment': 'INDUSTRIALS',
    'transport_equipment': 'INDUSTRIALS',
    'freight_mobility': 'INDUSTRIALS',
    'business_operations': 'INDUSTRIALS',
    'it_hardware': 'INFORMATION_TECHNOLOGY',
    'chips_components': 'INFORMATION_TECHNOLOGY',
    'software_information': 'INFORMATION_TECHNOLOGY',
    'chemical_inputs': 'MATERIALS',
    'physical_materials': 'MATERIALS',
    'network_access': 'TELECOMMUNICATIONS',
    'utility_supply': 'UTILITIES',
}


def valid_scope(row, groups):
    status, sector, industry = row['status'], row['sector_id'], row['industry_id']
    if sector is not None and (not isinstance(sector, str) or sector not in SECTORS):
        return False
    if status == 'ASSIGNED':
        return (sector is not None and isinstance(industry, str) and industry in groups
                and PARENT_SECTOR.get(industry) == sector)
    if status == 'UNKNOWN':
        return industry is None
    return status in ('CONFLICT', 'NOT_APPLICABLE', 'PENDING_REVIEW') and sector is None and industry is None
