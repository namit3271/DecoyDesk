import axios from 'axios'

const api = axios.create({
  // Development talks directly to the local API. The packaged Electron app
  // uses same-origin /api paths, which the main-process protocol proxies only
  // to the loopback backend.
  baseURL: import.meta.env.DEV
    ? import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000'
    : '',
})

api.interceptors.request.use((config) => {
  const token = sessionStorage.getItem('decoydesk_token')

  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }

  return config
})

export default api
