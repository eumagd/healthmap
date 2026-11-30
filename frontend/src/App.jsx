import { Navigate, Route, Routes } from 'react-router-dom'
import LoginPage from './pages/LoginPage.jsx'
import PatientDashboardPage from './pages/PatientDashboardPage.jsx'
import PatientHistoryPage from './pages/PatientHistoryPage.jsx'
import SignupPage from './pages/SignupPage.jsx'

function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/cadastro" element={<SignupPage />} />
      <Route path="/paciente" element={<PatientDashboardPage />} />
      <Route
        path="/paciente/historico"
        element={<PatientHistoryPage />}
      />
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  )
}

export default App
