import { createFileRoute } from '@tanstack/react-router';
import { TaxesPage } from '@/features/settings/TaxesPage';
export const Route=createFileRoute('/_shell/settings/taxes')({head:()=>({meta:[{title:'Settings · Taxes — Megalos Charis Inn'},{name:'description',content:'Megalos Charis Inn settings · taxes configuration and audit controls.'},{property:'og:title',content:'Settings · Taxes — Megalos Charis Inn'},{property:'og:description',content:'Megalos Charis Inn settings · taxes configuration and audit controls.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Page});
function Page(){return <TaxesPage/>;}
