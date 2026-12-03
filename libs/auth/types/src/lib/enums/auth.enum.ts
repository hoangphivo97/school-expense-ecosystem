export enum ConflictReason{
  CAD = 'CODE_ALREADY_CLAIMED',
  EMWP ='EMAIL_MISMATCH_WITH_PRECREATED',
  NONE = 'NONE'
}

export enum RegistrationWizardStep {
  PROFILE_SETUP = 0,
  WAITING_APPROVAL = 1,
  REJECTED = 2,
}