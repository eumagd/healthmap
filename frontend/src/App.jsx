import { Navigate, Route, Routes } from 'react-router-dom'
import LoginPage from './pages/LoginPage.jsx'
import LaboratoryDashboardPage from './pages/LaboratoryDashboardPage.jsx'
import LaboratoryExamUploadPage from './pages/LaboratoryExamUploadPage.jsx'
import PhysicianDashboardPage from './pages/PhysicianDashboardPage.jsx'
import PhysicianRecordCorrectionPage from './pages/PhysicianRecordCorrectionPage.jsx'
import PhysicianNewRecordPage from './pages/PhysicianNewRecordPage.jsx'
import PhysicianPatientHistoryPage from './pages/PhysicianPatientHistoryPage.jsx'
import PatientAuthorizationsPage from './pages/PatientAuthorizationsPage.jsx'
import PatientAuditPage from './pages/PatientAuditPage.jsx'
import PatientDashboardPage from './pages/PatientDashboardPage.jsx'
import PatientHistoryPage from './pages/PatientHistoryPage.jsx'
import PatientRecordDetailPage from './pages/PatientRecordDetailPage.jsx'
import PatientShareHistoryPage from './pages/PatientShareHistoryPage.jsx'
import SignupPage from './pages/SignupPage.jsx'

function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/cadastro" element={<SignupPage />} />
      <Route
        path="/laboratorio"
        element={<LaboratoryDashboardPage />}
      />
      <Route
        path="/laboratorio/exames/novo"
        element={<LaboratoryExamUploadPage />}
      />
      <Route path="/medico" element={<PhysicianDashboardPage />} />
      <Route
        path="/medico/pacientes/:patientId"
        element={<PhysicianPatientHistoryPage />}
      />
      <Route
        path="/medico/pacientes/:patientId/registro/novo"
        element={<PhysicianNewRecordPage />}
      />
      <Route
        path="/medico/pacientes/:patientId/registro/:recordId/correcao"
        element={<PhysicianRecordCorrectionPage />}
      />
      <Route path="/paciente" element={<PatientDashboardPage />} />
      <Route
        path="/paciente/autorizacoes"
        element={<PatientAuthorizationsPage />}
      />
      <Route path="/paciente/auditoria" element={<PatientAuditPage />} />
      <Route
        path="/paciente/historico"
        element={<PatientHistoryPage />}
      />
      <Route
        path="/paciente/historico/:recordId"
        element={<PatientRecordDetailPage />}
      />
      <Route
        path="/paciente/compartilhar"
        element={<PatientShareHistoryPage />}
      />
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  )
}

export default App
