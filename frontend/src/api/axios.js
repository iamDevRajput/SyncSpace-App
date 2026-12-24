import axios from 'axios'

const API = axios.create({
    baseURL: import.meta.env.VITE_API_URL || 'http://localhost:3000/api'
})

API.interceptors.request.use((req) => {
    const token = localStorage.getItem('token')
    if (token) {
        req.headers.Authorization = `Bearer ${token}`
    }
    return req
})

API.interceptors.response.use(
    (res) => res,
    (err) => {
        const isAuthEndpoint = err.config?.url?.includes('/auth/')
        if (err.response?.status === 401 && !isAuthEndpoint) {
            localStorage.removeItem('token')
        }
        return Promise.reject(err)
    }
)

export default API
