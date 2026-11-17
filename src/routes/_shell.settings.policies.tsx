import { createFileRoute } from '@tanstack/react-router';
import { PoliciesPage } from '@/features/settings/PoliciesPage';
export const Route=createFileRoute('/_shell/settings/policies')({head:()=>({meta:[{title:'Settings · Policies — Megalos Charis Inn'},{name:'description',content:'Megalos Charis Inn settings · policies configuration and audit controls.'},{property:'og:title',content:'Settings · Policies — Megalos Charis Inn'},{property:'og:description',content:'Megalos Charis Inn settings · policies configuration and audit controls.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Page});
function Page(){return <PoliciesPage/>;}
