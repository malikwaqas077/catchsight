import { useQuery } from '@tanstack/react-query'
import { api } from '../api/client'
export const useInfo = () => useQuery({ queryKey: ['info'], queryFn: api.info })
