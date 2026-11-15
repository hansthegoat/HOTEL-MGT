import { createFileRoute } from '@tanstack/react-router';
import { SettingsHub } from '@/features/settings/SettingsHub';
export const Route=createFileRoute('/_shell/settings/')({head:()=>({meta:[{title:'Settings · Index — Serene Court'},{name:'description',content:'Serene Court settings · index configuration and audit controls.'},{property:'og:title',content:'Settings · Index — Serene Court'},{property:'og:description',content:'Serene Court settings · index configuration and audit controls.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Page});
function Page(){return <SettingsHub/>;}
