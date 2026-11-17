import { createFileRoute } from '@tanstack/react-router';
import { RolesPage } from '@/features/staff/RolesPage';
export const Route=createFileRoute('/_shell/staff/roles/')({head:()=>({meta:[{title:'Staff · Roles · Index — Megalos Charis Inn'},{name:'description',content:'Megalos Charis Inn staff · roles · index configuration and audit controls.'},{property:'og:title',content:'Staff · Roles · Index — Megalos Charis Inn'},{property:'og:description',content:'Megalos Charis Inn staff · roles · index configuration and audit controls.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Page});
function Page(){return <RolesPage/>;}
