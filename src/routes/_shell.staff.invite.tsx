import { createFileRoute } from '@tanstack/react-router';
import { InvitePage } from '@/features/staff/InvitePage';
export const Route=createFileRoute('/_shell/staff/invite')({head:()=>({meta:[{title:'Staff · Invite — Serene Court'},{name:'description',content:'Serene Court staff · invite configuration and audit controls.'},{property:'og:title',content:'Staff · Invite — Serene Court'},{property:'og:description',content:'Serene Court staff · invite configuration and audit controls.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Page});
function Page(){return <InvitePage/>;}
