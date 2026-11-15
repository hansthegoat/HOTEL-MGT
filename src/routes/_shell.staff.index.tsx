import { createFileRoute } from '@tanstack/react-router';
import { StaffPage } from '@/features/staff/StaffPage';
export const Route=createFileRoute('/_shell/staff/')({head:()=>({meta:[{title:'Staff · Index — Serene Court'},{name:'description',content:'Serene Court staff · index configuration and audit controls.'},{property:'og:title',content:'Staff · Index — Serene Court'},{property:'og:description',content:'Serene Court staff · index configuration and audit controls.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Page});
function Page(){return <StaffPage/>;}
