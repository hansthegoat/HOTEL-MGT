import { createFileRoute } from '@tanstack/react-router';
import { RatesPage } from '@/features/settings/RatesPage';
export const Route=createFileRoute('/_shell/settings/rates')({head:()=>({meta:[{title:'Settings · Rates — Serene Court'},{name:'description',content:'Serene Court settings · rates configuration and audit controls.'},{property:'og:title',content:'Settings · Rates — Serene Court'},{property:'og:description',content:'Serene Court settings · rates configuration and audit controls.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Page});
function Page(){return <RatesPage/>;}
