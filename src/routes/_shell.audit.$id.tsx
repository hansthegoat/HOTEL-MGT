import { createFileRoute } from '@tanstack/react-router';
import { AuditDetailPage } from '@/features/audit/AuditPage';
export const Route=createFileRoute('/_shell/audit/$id')({head:()=>({meta:[{title:'Audit · Detail — Megalos Charis Inn'},{name:'description',content:'Megalos Charis Inn audit · detail configuration and audit controls.'},{property:'og:title',content:'Audit · Detail — Megalos Charis Inn'},{property:'og:description',content:'Megalos Charis Inn audit · detail configuration and audit controls.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Page});
function Page(){const {id}=Route.useParams();return <AuditDetailPage id={id}/>;}
