import { createFileRoute } from '@tanstack/react-router';
import { StaffDetailPage } from '@/features/staff/StaffDetailPage';
export const Route=createFileRoute('/_shell/staff/$id')({head:()=>({meta:[{title:'Staff · Detail — Megalos Charis Inn'},{name:'description',content:'Megalos Charis Inn staff · detail configuration and audit controls.'},{property:'og:title',content:'Staff · Detail — Megalos Charis Inn'},{property:'og:description',content:'Megalos Charis Inn staff · detail configuration and audit controls.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Page});
function Page(){const {id}=Route.useParams();return <StaffDetailPage id={id}/>;}
