import { createFileRoute } from '@tanstack/react-router';
import { AuditPage } from '@/features/audit/AuditPage';
export const Route=createFileRoute('/_shell/audit/')({head:()=>({meta:[{title:'Audit · Index — Serene Court'},{name:'description',content:'Serene Court audit · index configuration and audit controls.'},{property:'og:title',content:'Audit · Index — Serene Court'},{property:'og:description',content:'Serene Court audit · index configuration and audit controls.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Page});
function Page(){return <AuditPage/>;}
