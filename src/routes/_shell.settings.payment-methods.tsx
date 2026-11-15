import { createFileRoute } from '@tanstack/react-router';
import { SettingsSectionPage } from '@/features/settings/SettingsSections';
export const Route=createFileRoute('/_shell/settings/payment-methods')({head:()=>({meta:[{title:'Settings · Payment-Methods — Serene Court'},{name:'description',content:'Serene Court settings · payment-methods configuration and audit controls.'},{property:'og:title',content:'Settings · Payment-Methods — Serene Court'},{property:'og:description',content:'Serene Court settings · payment-methods configuration and audit controls.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Page});
function Page(){return <SettingsSectionPage section="payment-methods"/>;}
