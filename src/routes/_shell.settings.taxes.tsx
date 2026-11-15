import { createFileRoute } from '@tanstack/react-router';
import { TaxesPage } from '@/features/settings/TaxesPage';
export const Route=createFileRoute('/_shell/settings/taxes')({head:()=>({meta:[{title:'Settings · Taxes — Serene Court'},{name:'description',content:'Serene Court settings · taxes configuration and audit controls.'},{property:'og:title',content:'Settings · Taxes — Serene Court'},{property:'og:description',content:'Serene Court settings · taxes configuration and audit controls.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Page});
function Page(){return <TaxesPage/>;}
