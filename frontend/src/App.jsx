import { Route, Routes } from 'react-router-dom'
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
import AdminPage from './pages/AdminPage.jsx'
import ProtectedRoute, { ProfileRedirect } from './components/ProtectedRoute.jsx'

function App() {
  return (
    <Routes>
      <Route path="/" element={<ProfileRedirect />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/cadastro" element={<SignupPage />} />
      <Route
        path="/admin"
        element={
          <ProtectedRoute allowedRole="admin">
            <AdminPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/laboratorio"
        element={
          <ProtectedRoute allowedRole="lab">
            <LaboratoryDashboardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/laboratorio/exames/novo"
        element={
          <ProtectedRoute allowedRole="lab">
            <LaboratoryExamUploadPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/medico"
        element={
          <ProtectedRoute allowedRole="doctor">
            <PhysicianDashboardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/medico/pacientes/:patientId"
        element={
          <ProtectedRoute allowedRole="doctor">
            <PhysicianPatientHistoryPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/medico/pacientes/:patientId/registro/novo"
        element={
          <ProtectedRoute allowedRole="doctor">
            <PhysicianNewRecordPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/medico/pacientes/:patientId/registro/:recordId/correcao"
        element={
          <ProtectedRoute allowedRole="doctor">
            <PhysicianRecordCorrectionPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/paciente"
        element={
          <ProtectedRoute allowedRole="patient">
            <PatientDashboardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/paciente/autorizacoes"
        element={
          <ProtectedRoute allowedRole="patient">
            <PatientAuthorizationsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/paciente/auditoria"
        element={
          <ProtectedRoute allowedRole="patient">
            <PatientAuditPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/paciente/historico"
        element={
          <ProtectedRoute allowedRole="patient">
            <PatientHistoryPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/paciente/historico/:recordId"
        element={
          <ProtectedRoute allowedRole="patient">
            <PatientRecordDetailPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/paciente/compartilhar"
        element={
          <ProtectedRoute allowedRole="patient">
            <PatientShareHistoryPage />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<ProfileRedirect />} />
    </Routes>
  )
}

export default App
