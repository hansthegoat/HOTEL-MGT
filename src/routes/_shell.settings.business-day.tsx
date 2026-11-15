import { createFileRoute } from '@tanstack/react-router';
import { SettingsSectionPage } from '@/features/settings/SettingsSections';
export const Route=createFileRoute('/_shell/settings/business-day')({head:()=>({meta:[{title:'Settings · Business-Day — Serene Court'},{name:'description',content:'Serene Court settings · business-day configuration and audit controls.'},{property:'og:title',content:'Settings · Business-Day — Serene Court'},{property:'og:description',content:'Serene Court settings · business-day configuration and audit controls.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Page});
function Page(){return <SettingsSectionPage section="business-day"/>;}
