import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/mock-data";
import { getStaff } from "@/lib/auth";
export function useGuests() {
  return useQuery({
    queryKey: ["hospitality", "guests", getStaff().role],
    queryFn: () => api.hospitality.read(getStaff().role),
  });
}
export function useCommunications() {
  return useQuery({
    queryKey: ["hospitality", "communications", getStaff().role],
    queryFn: () => api.hospitality.communications(getStaff().role),
    refetchInterval: 5000,
  });
}
export function useHospitalityAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["hospitality"] });
      qc.invalidateQueries({ queryKey: ["configuration"] });
      qc.invalidateQueries({ queryKey: ["finance"] });
      qc.invalidateQueries({ queryKey: ["reservations"] });
    },
  });
}
