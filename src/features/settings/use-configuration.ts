import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { getStaff } from '@/lib/auth';
import { readConfiguration } from '@/lib/configuration';
export const configurationKey=['configuration'] as const;
export function useConfiguration(){const role=getStaff().role;return useQuery({queryKey:[...configurationKey,role],queryFn:async()=>{await new Promise(r=>setTimeout(r,350));return readConfiguration(role);},refetchInterval:5000});}
export function useConfigAction(){const qc=useQueryClient();const m=useMutation({mutationFn:async(fn:()=>unknown)=>{await new Promise(r=>setTimeout(r,600));return fn();},onSuccess:()=>{qc.invalidateQueries({queryKey:configurationKey});qc.invalidateQueries({queryKey:['finance']});qc.invalidateQueries({queryKey:['operations']});},onError:(e:Error)=>toast.error(e.message)});return {busy:m.isPending,error:m.error?.message,run:async(fn:()=>unknown,message='Changes saved · audit entry recorded')=>{const result=await m.mutateAsync(fn);toast.success(message);return result;}};}
