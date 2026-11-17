import { createFileRoute } from '@tanstack/react-router';
import { RoleDetailPage } from '@/features/staff/RolesPage';
export const Route=createFileRoute('/_shell/staff/roles/$id')({head:()=>({meta:[{title:'Staff · Roles · Detail — Megalos Charis Inn'},{name:'description',content:'Megalos Charis Inn staff · roles · detail configuration and audit controls.'},{property:'og:title',content:'Staff · Roles · Detail — Megalos Charis Inn'},{property:'og:description',content:'Megalos Charis Inn staff · roles · detail configuration and audit controls.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Page});
function Page(){const {id}=Route.useParams();return <RoleDetailPage id={id}/>;}
