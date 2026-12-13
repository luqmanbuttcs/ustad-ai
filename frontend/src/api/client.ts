import axios, { AxiosError } from 'axios'

export class ApiError extends Error {
  status: number
  code: string
  details: Record<string, unknown>
  constructor(status: number, code: string, message: string, details: Record<string, unknown> = {}) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

export const api = axios.create({ baseURL: '/api', timeout: 30_000 })

api.interceptors.response.use(
  (r) => r,
  (err: AxiosError<{ error?: { code: string; message: string; details?: Record<string, unknown> } }>) => {
    const body = err.response?.data?.error
    if (body) throw new ApiError(err.response!.status, body.code, body.message, body.details)
    if (err.code === 'ECONNABORTED') throw new ApiError(0, 'TIMEOUT', 'The server took too long to answer. Please try again.')
    throw new ApiError(err.response?.status ?? 0, 'NETWORK', 'Cannot reach the server. Is the backend running?')
  },
)
