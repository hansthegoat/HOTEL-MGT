import { createFileRoute } from '@tanstack/react-router';
import { SettingsSectionPage } from '@/features/settings/SettingsSections';
export const Route=createFileRoute('/_shell/settings/approvals')({head:()=>({meta:[{title:'Settings · Approvals — Serene Court'},{name:'description',content:'Serene Court settings · approvals configuration and audit controls.'},{property:'og:title',content:'Settings · Approvals — Serene Court'},{property:'og:description',content:'Serene Court settings · approvals configuration and audit controls.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Page});
function Page(){return <SettingsSectionPage section="approvals"/>;}
