import { createFileRoute } from '@tanstack/react-router';
import { SettingsSectionPage } from '@/features/settings/SettingsSections';
export const Route=createFileRoute('/_shell/settings/security')({head:()=>({meta:[{title:'Settings · Security — Serene Court'},{name:'description',content:'Serene Court settings · security configuration and audit controls.'},{property:'og:title',content:'Settings · Security — Serene Court'},{property:'og:description',content:'Serene Court settings · security configuration and audit controls.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Page});
function Page(){return <SettingsSectionPage section="security"/>;}
