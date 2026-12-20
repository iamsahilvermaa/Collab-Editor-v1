// Preserve older invitations and verification links addressed to the domain root.
const incoming = new URLSearchParams(location.hash.slice(1))
if (incoming.has('invite') || incoming.has('verify') || new URLSearchParams(location.search).has('verify')) {
  location.replace('/app/index.html' + location.search + location.hash)
}
const $=s=>document.querySelector(s),main=$('main'),url=$('.app').href
const paths={arrow:'M5 19 19 5M6 5h13v13',right:'M3 12h17m-7-7 7 7-7 7',book:'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',undo:'M8 4 3 9l5 5M3 9h11a6 6 0 0 1 0 12h-3',redo:'M16 4l5 5-5 5m5-5H10a6 6 0 0 0 0 12h3',list:'M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5',align:'M3 5h18M3 10h12M3 15h18M3 20h12',download:'M12 3v12m-5-5 5 5 5-5M3 15v6h18v-6'}
function icon(k){return '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[k]+'"/></svg>'}
$('header i').innerHTML=icon('arrow')
const docs={
docs:['Getting started','Start with a draft, then invite your team when the document is ready.', 'Create your first document','Open the application and sign in for a shared workspace. Create a document from the dashboard and replace the default title with a name your team will recognise.','Write a short outline','Select text and use the formatting toolbar to add headings, lists and emphasis. For a group report, give each section a heading and assign it to a teammate.','Try it here','The homepage sample is editable. Select a sentence and try Bold or a list. Use the download button to keep a plain-text copy. Edits disappear when you leave the page.'],
share:['Sharing & permissions','Open the document and choose Share. Invite someone by email or copy a share link with the access level you want.','Owner','Manage access and decide who can work on the document. Review the recipient list before sharing a private draft.','Editor','Choose this role for teammates who need to change the text. Two editors can work in different sections at the same time.','Viewer','Choose this role for someone who only needs to read. If a teammate cannot type, check their role and the account they used to accept the invitation.'],
live:['Live collaboration','Ask a teammate to open the same shared document. Their cursor shows where they are working.','Write together','Try adding headings while a teammate writes the introduction. CoDocs merges both sets of changes. Review the paragraph together if you edited the same sentence.','Chat in context','Open the document chat to discuss a change. Include the section heading in your message so others can find it.','Join a voice room','Join voice from the document and allow microphone access if you want to speak. Mute yourself while listening and leave the room when finished.'],
history:['Version history','Use history when you need to review an earlier draft or recover a deleted section.','Review a snapshot','Open the history panel in the editor. Choose an earlier version by its date and time and compare its contents with the current draft.','Restore carefully','Save a copy of the current text and tell collaborators before restoring an older version. If you only need one paragraph, copy that passage back into the current draft instead.'],
architecture:['Technical architecture','CoDocs combines a React editor with a Java backend. Follow one edit from a browser to the rest of the team.','1. React and Tiptap','React renders the workspace. Tiptap turns typing and formatting into changes to a structured document.','2. Yjs and WebSockets','Yjs represents changes as updates that can merge even when they arrive in different orders. A WebSocket carries updates between connected clients and the Spring Boot service. Temporary awareness data lets the editor display remote cursors.','3. Spring Boot and PostgreSQL','The backend checks identity and document permissions and stores document data in PostgreSQL on Neon. Brevo delivers invitations. WebRTC carries voice between participants.','4. Deployment','The frontend and backend are packaged together with Docker and hosted on Render. Open app launches the editor in a separate tab on this domain.'],
help:['Troubleshooting','Start by checking which document and account you have open.','The editor takes time to open','The Render service may need time to start after a period of inactivity. Wait briefly, then reload once.','My teammate cannot edit','Check that they signed in with the invited email and have Editor access. Make sure both of you opened the same shared document.','Changes stopped appearing','Copy unsaved text somewhere safe before refreshing. Check your connection and reopen the shared link.','Nobody can hear me','Check the mute control, the selected microphone and the browser’s microphone permission for the application.']}
const info={
about:['About CoDocs','A shared workspace for group projects.','CoDocs started with a familiar student problem. Everyone had a different copy of the report, and the discussion was buried in a separate chat.','The project','CoDocs brings writing, conversation and revision history into the same document. A group can divide a report into sections, work together and give a teacher read-only access for review.','Developer','Sahil Verma · BCA, School of Computer Science & Applications, IIMT University.','Behind the editor','The application uses React, Tiptap, Yjs, Java, Spring Boot and PostgreSQL.'],
privacy:['Privacy','How this site handles your work','The sample editor keeps your changes in the current page. Leaving or refreshing the page clears them. Downloading creates a text file on your device.','Opening CoDocs','The separate CoDocs application handles accounts, document content, invitations and chat history. People you grant access to can see shared content. Review permissions before sharing a link.','Microphone access','Voice conversations use WebRTC. Your browser manages microphone permission. You can revoke it in your site settings.'],
terms:['Terms of use','Using the CoDocs project','Use the editor for work you have permission to create, edit and share. Respect other contributors and the access level the document owner assigns to you.','Keep a copy','CoDocs is an academic project. Features and availability may change. Keep separate backups of important coursework and avoid uploading sensitive information.','Attribution','CoDocs was developed by Sahil Verma. Third-party tools and marks belong to their respective owners.']}
const features=[
['Real-time editing','Work on the same page and see where teammates are typing.','Group report',['Aanya is writing the introduction','Sahil is editing the research plan','Kabir is reviewing the conclusion'],'live'],
['Document sharing','Give each person the access they need.','Document access',['Sahil · Owner','Aanya · Editor','Kabir · Viewer'],'share'],
['Chat and voice','Discuss the draft while it’s open.','Project chat',['Aanya · Can we review the outline?','Sahil · Yes, I’ll join the voice room.','Kabir · I’ll take notes here.'],'live'],
['Version history','Look back at earlier drafts and recover changes.','Previous drafts',['Today · Final review','Yesterday · Research notes','Monday · First outline'],'history']]
function select(n){let f=features[n];$('.switch').innerHTML=features.map(([t,p],i)=>`<button aria-pressed="${n===i}" class="${n===i?'on':''}" onclick="select(${i});this.blur();document.querySelector('.switch .on').focus({preventScroll:true})">${t}${n===i?'<p>'+p+'</p>':''}</button>`).join('');$('.example').innerHTML='<article><div class="kicker">Example</div><h3>'+f[2]+'</h3>'+f[3].map(x=>'<p>'+x+'</p>').join('')+'<a href="#'+f[4]+'">Read the guide →</a></article>'}
const pointer=(n,name)=>`<span aria-hidden="true" class="pointer p${n}"><svg width="28" height="30" viewBox="0 0 28 30"><path d="M2 2L26 14 15 17 10 28Z"/></svg><b>${name}</b></span>`
const launch=`<a class="button" href="${url}" target="_blank" rel="noopener">Open CoDocs ${icon('arrow')}</a>`
const sample='<h2>Project kickoff</h2><p>Let’s agree on the goals, timeline and responsibilities for our next release.</p><h3>Meeting agenda</h3><ul><li>Define the scope of the first release</li><li>Assign tasks and set review dates</li></ul>'
function home(){main.innerHTML=`<section class="hero"><div class="stage wrap">
<div class="copy"><div class="eyebrow"><svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none"><circle cx="9" cy="8" r="4"/><path d="M2 21v-2a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v2M16 4q7 4 0 8m2 3q5 1 4 6"/></svg>Real-time collaboration</div><h1>One doc.<em>Infinite ideas.</em></h1><p>Write, edit and chat with your team in real time. Keep every draft and discussion in one place.</p><div class="actions">${launch}<a class="button light" href="#docs">${icon('book')} Read the docs</a></div></div>
<div class="scene" aria-hidden="true">
<div class="orbit"></div><div class="orbit second"></div>
<div class="model"><span class="bead one"></span><span class="bead two"></span><span class="star">✦</span><span class="star tiny">✦</span>
${['paper','bubble','pencil','check'].map(x=>'<div class="part '+x+'3d"><img src="/codocs-site/'+x+'.webp" alt="" draggable="false"></div>').join('')}
${pointer(1,'Sahil')}${pointer(2,'Aanya')}</div>
</div></div>
<div class="demoTitle"><a href="#demo"><span>Try the editor</span> <svg width="17" height="17" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2"><path d="M12 3v17m-7-7 7 7 7-7"/></svg></a></div>
<div class="window" id="demo"><div class="bar"><div class="row"><img src="/codocs-site/logo.svg" alt=""><span class="muted">Workspace &nbsp; /</span>Project kickoff</div><div class="row"><div class="avatars" aria-label="Sample collaborators"><span>SV</span><span>AR</span><span>KM</span></div><button class="button small" id="save">${icon('download')} Download</button></div></div>
<div class="tools" role="group" aria-label="Text formatting">${[['undo','Undo'],['redo','Redo'],null,['formatBlock'],null,['bold','Bold','<b>B</b>'],['italic','Italic','<i style="font:bold italic 16px Georgia">I</i>'],['underline','Underline','<u>U</u>'],['strikeThrough','Strikethrough','<s>S</s>'],null,['justifyLeft','Align left',icon('align')],['insertUnorderedList','Bullet list',icon('list')],['insertOrderedList','Numbered list','1. ☰']].map(a=>!a?'<hr>':a[0]==='formatBlock'?'<select aria-label="Paragraph style"><option value="p">Normal text</option><option value="h2">Heading 1</option><option value="h3">Heading 2</option></select>':'<button data-cmd="'+a[0]+'" aria-label="'+a[1]+'" title="'+a[1]+'">'+(a[2]||icon(a[0]))+'</button>').join('')}</div>
<div class="paper"><img class="cover" alt="" src="/codocs-site/landscape.svg"><div class="editor" role="textbox" aria-label="Editable example document" aria-multiline="true" contenteditable="true">${sample}</div></div><div class="bar end"><span>Editable sample · Changes aren’t saved</span><button id="reset">Reset sample</button></div></div></section>
<section id="features" class="wrap section features"><div class="kicker">Features</div><h2>How teams use CoDocs</h2><div class="split"><div class="switch"></div><div class="example"></div></div></section>`;select(0)
const stage=$('.stage'),model=$('.model')
const motion=matchMedia('(prefers-reduced-motion: reduce)')
function tilt(x,y){
 model.style.setProperty('--x',x+'deg')
 model.style.setProperty('--y',y+'deg')
}
stage.onpointermove=e=>{
 if(motion.matches||e.pointerType!=='mouse')return
 const b=stage.getBoundingClientRect()
 tilt(12*((e.clientX-b.left)/b.width-.5),10*(.5-(e.clientY-b.top)/b.height))
}
stage.onpointerleave=()=>tilt(0,0)
let ed=$('.editor'),range
ed.onpaste=e=>{e.preventDefault();document.execCommand('insertText',false,e.clipboardData.getData('text/plain'))}
ed.ondrop=e=>e.preventDefault()
document.onselectionchange=()=>{let s=getSelection();if(s.rangeCount&&ed.contains(s.getRangeAt(0).commonAncestorContainer)){range=s.getRangeAt(0).cloneRange();let el=s.anchorNode.nodeType===1?s.anchorNode:s.anchorNode.parentElement;$('.tools select').value=el.closest('h2,h3')?.localName||'p'}}
function format(c,v){ed.focus();if(range&&ed.contains(range.commonAncestorContainer)){let s=getSelection();s.removeAllRanges();s.addRange(range)}document.execCommand(c,false,v)}
document.querySelectorAll('[data-cmd]').forEach(b=>{b.onmousedown=e=>e.preventDefault();b.onclick=()=>format(b.dataset.cmd)})
$('.tools select').onchange=e=>format('formatBlock',e.target.value)
$('#reset').onclick=()=>{ed.innerHTML=sample;range=null}
$('#save').onclick=()=>{let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([ed.innerText],{type:'text/plain'}));a.download='CoDocs-sample.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}}
function route(){let k=location.hash.slice(1)||'home';if(k==='top'){scrollTo(0,0);return}
let d=Object.hasOwn(docs,k),a=d?docs[k]:Object.hasOwn(info,k)?info[k]:null
document.onselectionchange=null
document.querySelectorAll('nav a').forEach(x=>x.classList.toggle('active',x.hash==='#'+(d?'docs':k)))
document.title=(a?a[0]+' · ':'')+'CoDocs — Collaborative editor'
if(!a){if(!$('.stage'))home()}else{let [title,lead,...rest]=a;main.innerHTML=`<section class="wrap section page"><div class="kicker">CoDocs</div><h1>${d?'Documentation':title}</h1><p class="intro">${d?'Guides for writers, reviewers and developers.':lead}</p><div class="${d?'guide':''}">${d?'<aside class="links">'+Object.entries(docs).map(([id,[name]])=>'<a class="'+(id===k?'active':'')+'" href="#'+id+'">'+name+'</a>').join('')+'</aside>':''}<article>${d?'<h2>'+title+'</h2><p>'+lead+'</p>':'<p>'+rest.shift()+'</p>'}${rest.map((x,i)=>i%2?'<p>'+x+'</p>':'<h3>'+x+'</h3>').join('')}<a href="#${k==='docs'?'demo':k==='about'?'architecture':'docs'}">${k==='docs'?'Try the sample editor':k==='about'?'Explore the architecture':'Getting started'} →</a></article></div></section>`;if(d) $('.links').scrollLeft=$('.links .active').offsetLeft-25}
scrollTo(0,0);if(['features','demo'].includes(k))document.getElementById(k).scrollIntoView()}
window.onhashchange=route;route()
