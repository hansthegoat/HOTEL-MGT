import { createFileRoute } from '@tanstack/react-router';
import { SettingsSectionPage } from '@/features/settings/SettingsSections';
export const Route=createFileRoute('/_shell/settings/approvals')({head:()=>({meta:[{title:'Settings · Approvals — Megalos Charis Inn'},{name:'description',content:'Megalos Charis Inn settings · approvals configuration and audit controls.'},{property:'og:title',content:'Settings · Approvals — Megalos Charis Inn'},{property:'og:description',content:'Megalos Charis Inn settings · approvals configuration and audit controls.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Page});
function Page(){return <SettingsSectionPage section="approvals"/>;}
