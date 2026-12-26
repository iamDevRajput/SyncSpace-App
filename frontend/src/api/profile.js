import API from './axios'

export const getMyProfile = () => API.get('/profile/me')
export const updateMyProfile = (payload) => API.put('/profile/me', payload)
export const changeMyPassword = (payload) => API.post('/profile/change-password', payload)
export const revokeOtherSessions = () => API.post('/profile/revoke-other-sessions')
