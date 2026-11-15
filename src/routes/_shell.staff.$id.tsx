import { createFileRoute } from '@tanstack/react-router';
import { StaffDetailPage } from '@/features/staff/StaffDetailPage';
export const Route=createFileRoute('/_shell/staff/$id')({head:()=>({meta:[{title:'Staff · Detail — Serene Court'},{name:'description',content:'Serene Court staff · detail configuration and audit controls.'},{property:'og:title',content:'Staff · Detail — Serene Court'},{property:'og:description',content:'Serene Court staff · detail configuration and audit controls.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Page});
function Page(){const {id}=Route.useParams();return <StaffDetailPage id={id}/>;}
