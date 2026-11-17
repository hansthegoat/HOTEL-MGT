import { createFileRoute } from '@tanstack/react-router';
import { SettingsSectionPage } from '@/features/settings/SettingsSections';
export const Route=createFileRoute('/_shell/settings/security')({head:()=>({meta:[{title:'Settings · Security — Megalos Charis Inn'},{name:'description',content:'Megalos Charis Inn settings · security configuration and audit controls.'},{property:'og:title',content:'Settings · Security — Megalos Charis Inn'},{property:'og:description',content:'Megalos Charis Inn settings · security configuration and audit controls.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Page});
function Page(){return <SettingsSectionPage section="security"/>;}
