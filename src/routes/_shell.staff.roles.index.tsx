import { createFileRoute } from '@tanstack/react-router';
import { RolesPage } from '@/features/staff/RolesPage';
export const Route=createFileRoute('/_shell/staff/roles/')({head:()=>({meta:[{title:'Staff · Roles · Index — Serene Court'},{name:'description',content:'Serene Court staff · roles · index configuration and audit controls.'},{property:'og:title',content:'Staff · Roles · Index — Serene Court'},{property:'og:description',content:'Serene Court staff · roles · index configuration and audit controls.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Page});
function Page(){return <RolesPage/>;}
