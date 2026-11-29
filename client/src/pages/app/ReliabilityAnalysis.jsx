import { usePermissions } from '../../hooks/usePermissions'
import ReliabilityCalculator from '../../components/reliability/ReliabilityCalculator'
import '../../components/company/CompanyShared.css'

function canPickAnyLocation({ isOrgAdmin, accessRole }) {
  if (isOrgAdmin) return true
  const roleName = accessRole?.name?.trim().toLowerCase() || ''
  return roleName === 'admin'
}

export default function ReliabilityAnalysis() {
  const {
    loading: permLoading,
    canCreate,
    isOrgAdmin,
    locationId: myLocationId,
    departmentId: myDepartmentId,
    accessRole,
  } = usePermissions()

  if (permLoading) {
    return (
      <div className="company-page">
        <div className="company-loading">Loading...</div>
      </div>
    )
  }

  const canSelectAnyLocation = canPickAnyLocation({ isOrgAdmin, accessRole })
  const scopedLocationId = canSelectAnyLocation ? '' : (myLocationId || '')
  const scopedDepartmentId = canSelectAnyLocation ? '' : (myDepartmentId || '')

  return (
    <div className="company-page wo-page">
      <ReliabilityCalculator
        canManage={canCreate('reliability')}
        scopedLocationId={scopedLocationId}
        scopedDepartmentId={scopedDepartmentId}
        canPickLocation={canSelectAnyLocation}
      />
    </div>
  )
}
