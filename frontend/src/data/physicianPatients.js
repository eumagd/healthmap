const physicianPatients = [
  {
    id: 'joao-silva',
    name: 'João S.',
    identity: '0x7a3f…91',
    access: 'Exames, prescrições',
    expiresIn: '7 dias',
    status: 'ok',
    permissionsSummary: 'ver exames e prescrições · inserir diagnóstico',
    restrictedSummary:
      'Cirurgias e alteração de registros anteriores não estão autorizados.',
    authorizationToken: 'hm_7Kq2…x9Fa',
    authorizationExpiresAt: '07/12/2026',
    canInsertTypes: ['Diagnóstico'],
    authoredRecordIds: ['diagnostico'],
    recordIds: ['exame-sangue', 'prescricao', 'exame-imagem'],
  },
  {
    id: 'maria-lima',
    name: 'Maria L.',
    identity: '0x2c9e…14',
    access: 'Prescrições',
    expiresIn: '2 dias',
    status: 'warning',
    permissionsSummary: 'ver prescrições',
    restrictedSummary:
      'Exames, diagnósticos, cirurgias e alterações não estão autorizados.',
    authorizationToken: 'hm_3Lm8…q2Pa',
    authorizationExpiresAt: '02/12/2026',
    canInsertTypes: [],
    authoredRecordIds: [],
    recordIds: [],
  },
]

export default physicianPatients
