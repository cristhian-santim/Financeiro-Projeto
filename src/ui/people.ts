/** Pessoas da casa e cores dos avatares (fixas no app antigo). */
export const PEOPLE = ['Casa', 'Cristhian', 'Vitória'] as const
export const AVATAR_COLOR: Record<string, string> = { Cristhian: '#2f6fb5', 'Vitória': '#b5527a', Casa: '#6c7f75' }
export const avatarColor = (pe: string) => AVATAR_COLOR[pe] ?? '#6c7f75'
