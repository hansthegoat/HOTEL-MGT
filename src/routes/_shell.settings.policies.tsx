import { createFileRoute } from '@tanstack/react-router';
import { PoliciesPage } from '@/features/settings/PoliciesPage';
export const Route=createFileRoute('/_shell/settings/policies')({head:()=>({meta:[{title:'Settings · Policies — Serene Court'},{name:'description',content:'Serene Court settings · policies configuration and audit controls.'},{property:'og:title',content:'Settings · Policies — Serene Court'},{property:'og:description',content:'Serene Court settings · policies configuration and audit controls.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Page});
function Page(){return <PoliciesPage/>;}
