/** The Christmas event: shader engine, snow and starlight, picture effects and name styles, the 25 rewards, event state, festive looks.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

  /* ===================== Christmas event, profiles and friends =====================
     One WebGL program draws every animated banner, shader name style and the
     flame ring (warped noise, contour bands, a slight red/cyan split and grain,
     after the filtr tool). Profiles live in settings.profile (synced like the
     rest of the settings); the picture and banner image are uploaded to the
     relay so friends see them. The advent calendar is settings.advent. */
  function xmReduced() { return !!settings.reduceMotion || !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); }

  /* ----- shader engine ----- */
  var XFX = {
    snowfall: { n: 'Snowfall Night', m: 1, c: ['#081226', '#10204a', '#1d3a70', '#3a5f9a'], p: [0, .25, 0, .05], sn: 1, fest: 1 },
    aurora: { n: 'Northern Lights', m: 0, c: ['#04101c', '#0c3d4a', '#2fd38a', '#a4b4f0'], p: [0, .45, 1.2, .05], sn: .25, fest: 1 },
    candy: { n: 'Candy Cane', m: 2, c: ['#fff5f5', '#ffe3e3', '#e5383b', '#a4161a'], p: [0, .18, 1, .04], sn: 0, fest: 1 },
    ember: { n: 'Fireplace', m: 3, c: ['#0b0303', '#7a1208', '#f26419', '#ffd166'], p: [0, .2, 1.5, .06], sn: 0, fest: 1 },
    tinsel: { n: 'Gold Tinsel', m: 4, c: ['#2a1803', '#a8741a', '#f2c14e', '#fff3c4'], p: [3.2, .35, 2.5, .05], sn: .3, fest: 1 },
    frost: { n: 'Frosted Glass', m: 5, c: ['#0b2440', '#3f7fb3', '#bfe4ff', '#ffffff'], p: [0, .3, 1, .05], sn: .6, fest: 1 },
    plasma: { n: 'Violet Plasma', m: 6, c: ['#0f0f12', '#203cb0', '#8199ea', '#d7dbf9'], p: [1.6, .4, 2, .05], sn: 0 },
    chroma: { n: 'Chroma Waves', m: 7, c: ['#000000', '#2353d9', '#ff3b6b', '#ffffff'], p: [0, .3, 3.5, .06], sn: 0 },
    metal: { n: 'Soft Metal', m: 8, c: ['#1c1c22', '#6b6b79', '#d2d8e8', '#ffffff'], p: [4.5, .35, 1.5, .05], sn: 0 },
    flame: { n: 'Flames', m: 3, c: ['#1a0402', '#b3200d', '#ff7a1a', '#ffe08a'], p: [0, 0, 0, 0], sn: 0, ring: 1 },
    /* five more after the filtr presets (Mosaic Reflection, Bubble Wrap, Molten Scars Relief, Soft Errors, Metaphysics Pool) */
    mosaic: { n: 'Mosaic Reflection', m: 9, c: ['#08080a', '#ff0070', '#ffb3d1', '#ffffff'], p: [0, .25, 2, .05], sn: 0 },
    bubble: { n: 'Bubble Wrap', m: 10, c: ['#1f45c1', '#ff0027', '#ff814a', '#ffc1c1'], p: [0, .3, 1.5, .04], sn: 0 },
    molten: { n: 'Molten Relief', m: 11, c: ['#0b0000', '#7a0000', '#ff2c2c', '#faffbc'], p: [0, .25, 1, .05], sn: 0 },
    errors: { n: 'Soft Errors', m: 12, c: ['#05060f', '#00f7ff', '#ff3b6b', '#ffffff'], p: [0, .2, 3, .07], sn: 0 },
    pool: { n: 'Metaphysics Pool', m: 13, c: ['#000000', '#003fff', '#7c82ea', '#ffffff'], p: [0, .25, 2.5, .05], sn: 0 },
    /* brighter palettes for shader name styles, so letters stay readable on the dark card */
    t_plasma: { m: 6, c: ['#5474e3', '#8199ea', '#d6dcf8', '#ffffff'], p: [1.6, .4, 1.2, 0], sn: 0 },
    t_chroma: { m: 7, c: ['#5c8bff', '#4c72e2', '#ff4f7b', '#ffffff'], p: [0, .3, 2, 0], sn: 0 },
    t_metal: { m: 8, c: ['#8e8e9b', '#b3bac9', '#e2e6f1', '#ffffff'], p: [4.5, .35, 1, 0], sn: 0 },
    t_mosaic: { m: 9, c: ['#ff2f86', '#ff5fa2', '#ffb3d1', '#ffffff'], p: [0, .25, 1, 0], sn: 0 },
    t_bubble: { m: 10, c: ['#ff3d6e', '#ff814a', '#ffc1c1', '#ffffff'], p: [0, .3, 1, 0], sn: 0 },
    t_molten: { m: 11, c: ['#ff3b2f', '#ff6a3d', '#ffb36b', '#fff6c8'], p: [0, .25, .8, 0], sn: 0 },
    t_errors: { m: 12, c: ['#00e5ff', '#7af9ff', '#ff4f7b', '#ffffff'], p: [0, .2, 2, 0], sn: 0 },
    t_pool: { m: 13, c: ['#5b8cff', '#6782e6', '#8e94ed', '#ffffff'], p: [0, .25, 1.5, 0], sn: 0 },
    t_frost: { m: 5, c: ['#7fb8e6', '#a8d4f5', '#d9f0ff', '#ffffff'], p: [0, .3, .6, 0], sn: 0 },
    t_tinsel: { m: 4, c: ['#c9921f', '#e9b543', '#fde68a', '#fff8dc'], p: [3.2, .35, 1.5, 0], sn: 0 },
    t_candy: { m: 2, c: ['#ffffff', '#ffe3e3', '#ff4d4f', '#d61f22'], p: [0, .18, .8, 0], sn: 0 },
    /* picture-effect rings */
    r_halo: { n: 'Plasma Halo', m: 0, c: ['#0f0f12', '#3759df', '#adbef2', '#ffffff'], p: [0, 0, 0, 0], sn: 0, ring: 2 },
    r_chroma: { n: 'Chroma Ring', m: 0, c: ['#000000', '#2353d9', '#ff3b6b', '#ffffff'], p: [0, 0, 0, 0], sn: 0, ring: 3 },
    r_toxic: { n: 'Toxic Aura', m: 0, c: ['#0b1a05', '#3a7d0a', '#a3ff12', '#f4ffb0'], p: [0, 0, 0, 0], sn: 0, ring: 4 },
    r_chrome: { n: 'Liquid Chrome', m: 0, c: ['#1c1c22', '#6b6b79', '#d2d8e8', '#ffffff'], p: [0, 0, 0, 0], sn: 0, ring: 5 },
    r_glitch: { n: 'Glitch Halo', m: 0, c: ['#0b0b0d', '#ff0070', '#00e1ff', '#ffffff'], p: [0, 0, 0, 0], sn: 0, ring: 6 },
    /* app backgrounds: soft, one palette per theme so text stays readable */
    bg_aurora: { n: 'Aurora Drift', m: 0, c: ['#f9f7f5', '#e6ecfe', '#d6f3e6', '#d4dbf8'], cd: ['#0e0e12', '#151c33', '#173f39', '#2e2e38'], p: [0, .4, 0, .02], sn: 0 },
    bg_mist: { n: 'Plasma Mist', m: 6, c: ['#f9f7f5', '#ebeffe', '#dbe1f9', '#e8edfb'], cd: ['#111114', '#18181d', '#24242b', '#23232a'], p: [0, .35, 0, .02], sn: 0 },
    bg_silk: { n: 'Chroma Silk', m: 7, c: ['#f9f7f5', '#eaeffe', '#ffe9f1', '#e6eeff'], cd: ['#111114', '#18181e', '#1e1e25', '#16203f'], p: [0, .3, 1, .02], sn: 0 },
    bg_metal: { n: 'Liquid Metal', m: 8, c: ['#f5f4f0', '#ede9e2', '#d9deea', '#ffffff'], cd: ['#101013', '#19191f', '#25252e', '#34343a'], p: [3, .3, 0, .02], sn: 0 },
    bg_pool: { n: 'Ink Ripples', m: 13, c: ['#f9f7f5', '#ebeffe', '#dbe2f9', '#f7f6f2'], cd: ['#111114', '#16161a', '#1f1f26', '#292932'], p: [0, .25, 0, .02], sn: 0 }
  };
  var XFX_BANNERS = ['plasma', 'chroma', 'metal', 'mosaic', 'bubble', 'molten', 'errors', 'pool', 'snowfall', 'aurora', 'candy', 'ember', 'tinsel', 'frost'];
  var XBG = ['bg_aurora', 'bg_mist', 'bg_silk', 'bg_metal', 'bg_pool'];
  var XCARDFX = { holo: 'Holo', chroma: 'Chroma Edge', grain: 'Film Grain', liquid: 'Liquid Glow', scan: 'Scanlines' };
  var XFS = [
    'precision highp float;uniform vec2 R;uniform float T;uniform float M;uniform float RG;uniform vec3 C0,C1,C2,C3;uniform vec4 P;uniform float SN;',
    'vec3 m3(vec3 x){return x-floor(x*(1./289.))*289.;}vec2 m2(vec2 x){return x-floor(x*(1./289.))*289.;}vec3 pm(vec3 x){return m3(((x*34.)+1.)*x);}',
    'float sn(vec2 v){const vec4 C=vec4(.211324865405187,.366025403784439,-.577350269189626,.024390243902439);vec2 i=floor(v+dot(v,C.yy));vec2 x0=v-i+dot(i,C.xx);vec2 i1=(x0.x>x0.y)?vec2(1.,0.):vec2(0.,1.);vec4 x12=x0.xyxy+C.xxzz;x12.xy-=i1;i=m2(i);vec3 p=pm(pm(i.y+vec3(0.,i1.y,1.))+i.x+vec3(0.,i1.x,1.));vec3 m=max(.5-vec3(dot(x0,x0),dot(x12.xy,x12.xy),dot(x12.zw,x12.zw)),0.);m=m*m;m=m*m;vec3 x=2.*fract(p*C.www)-1.;vec3 h=abs(x)-.5;vec3 ox=floor(x+.5);vec3 a0=x-ox;m*=1.79284291400159-.85373472095314*(a0*a0+h*h);vec3 g;g.x=a0.x*x0.x+h.x*x0.y;g.yz=a0.yz*x12.xz+h.yz*x12.yw;return 130.*dot(m,g);}',
    'float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*sn(p);p=p*2.03+17.1;a*=.5;}return s;}',
    'vec3 gm(float t){t=clamp(t,0.,1.);if(t<.333)return mix(C0,C1,t*3.);if(t<.666)return mix(C1,C2,(t-.333)*3.);return mix(C2,C3,(t-.666)*3.);}',
    'float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}',
    'float fld(vec2 p){float t=T;vec2 q=p+P.y*vec2(fbm(p*1.2+vec2(0.,t*.06)),fbm(p*1.2+vec2(4.3,-t*.05)));float v;',
    'if(M<.5){v=.5+.6*fbm(vec2(q.x*1.5,q.y*.25-t*.05));v*=smoothstep(.75,-.2,p.y+.12*sin(p.x*2.+t*.3));v=pow(clamp(v,0.,1.),1.3);}',
    'else if(M<1.5){v=.18+.5*(p.y+.5)+.1*fbm(q*1.5+t*.03);v-=.25*smoothstep(-.18,-.45,p.y+.08*sin(p.x*3.));}',
    'else if(M<2.5){float s=fract((q.x+q.y*.7)*2.4-t*.12);v=smoothstep(.0,.03,s)*(1.-smoothstep(.47,.5,s));v=v*.85+.08*fbm(q*3.);}',
    'else if(M<3.5){vec2 f=vec2(p.x*2.4,p.y*1.7-t*.6);float n=fbm(f+.6*fbm(f*1.7+t*.2));v=clamp(.55-p.y*1.05+n*.55,0.,1.);}',
    'else if(M<4.5){v=.5+.5*fbm(q*1.6+t*.04);}',
    'else if(M<5.5){float r=1.-abs(fbm(q*2.4+t*.02));v=pow(r,3.)*.85+.25*(p.y+.5);}',
    'else if(M<6.5){v=.5+.5*sin(q.x*3.+fbm(q+t*.1)*4.+t*.4);}',
    'else if(M<7.5){v=.5+.5*sin((q.y+.18*sin(q.x*4.+t))*9.-t*.8);}',
    'else if(M<8.5){v=.5+.5*fbm(q*1.1+t*.03);}',
    'else if(M<9.5){vec2 g=q*4.;vec2 id=floor(g),f=fract(g)-.5;float r=length(f);vec2 pp=(id+.5+f*(1.-.6*r*r)*1.6)/4.;v=.5+.5*sin(pp.x*5.+sin(pp.y*4.+t*.6)*2.+t*.5);v=mix(v,v*.5,smoothstep(.4,.5,max(abs(f.x),abs(f.y))));}',
    'else if(M<10.5){vec2 g=p*5.;g.x+=.5*mod(floor(g.y),2.);vec2 f=fract(g)-.5;float r=length(f);float b=smoothstep(.43,.37,r);float h=fbm(q*1.5+t*.08)*.5+.5;float sp=pow(max(0.,1.-length(f-vec2(-.12,.14))*4.5),2.);v=mix(h*.55,h*.7+.3*(1.-r*2.)+sp*.7,b);}',
    'else if(M<11.5){float e=.012;vec2 z=q*2.2+t*.05;float h0=fbm(z),hx=fbm(z+vec2(e*2.2,0.)),hy=fbm(z+vec2(0.,e*2.2));vec3 n=normalize(vec3((h0-hx)/e*.05,(h0-hy)/e*.05,1.));float l=dot(n,normalize(vec3(-.5,.6,.62)));v=clamp(mix(l*(.55+.45*h0),.5+.5*h0,.3),0.,1.);}',
    'else if(M<12.5){float row=floor((p.y+.5)*14.);float jit=step(.72,hs(vec2(row,floor(t*3.))))*(hs(vec2(row,7.))-.5)*.35;vec2 z=q+vec2(jit,0.);v=.5+.5*sin(z.x*4.+fbm(z*1.3+t*.1)*3.);v=floor(v*6.)/6.;}',
    'else{float r=length(q*vec2(1.,1.3));v=.5+.5*sin(r*18.-t*1.6+fbm(q*2.+t*.1)*2.5);v=v*(smoothstep(1.2,.2,r)*.5+.5);}',
    'if(P.x>0.){float b=.5-.5*cos(6.2831*(P.x*v+t*.05));v=mix(v,b,.85);}return v;}',
    'float snw(vec2 uv){float s=0.;for(int l=0;l<3;l++){float fl=float(l);vec2 g=uv*vec2(R.x/R.y,1.)*(5.+fl*4.);g.y+=T*(.5+fl*.3);g.x+=sin(T*.5+fl*2.)*.3;vec2 id=floor(g),f=fract(g)-.5;if(hs(id+fl*7.)>.5){vec2 o=vec2(hs(id+1.3)-.5,hs(id+2.9)-.5)*.6;s+=smoothstep(.1-fl*.025,0.,length(f-o))*(1.-fl*.25);}}return s;}',
    'void main(){vec2 uv=gl_FragCoord.xy/R;vec2 p=(gl_FragCoord.xy-.5*R)/R.y;',
    'if(RG>.5){float r=length(p);float a=atan(p.y,p.x);float band=smoothstep(.5,.31,r)*smoothstep(.27,.34,r);float v;',
    'if(RG<1.5){float n=fbm(vec2(a*2.6+T*.25,r*8.-T*2.4));v=clamp(band*(.5+.65*n)*(.6+.4*sin(a))+band*.15,0.,1.);}',
    'else if(RG<2.5){v=band*(.5+.5*sin(a*3.+T*1.2+fbm(vec2(a,r*6.)+T*.2)*4.));}',
    'else if(RG<3.5){v=band*(.5+.5*sin(a*6.-T*2.));}',
    'else if(RG<4.5){float n=fbm(vec2(a*2.+T*.1,r*5.-T*.8));v=band*smoothstep(-.2,.6,n);}',
    'else if(RG<5.5){float n=fbm(vec2(a*.8,r*2.)+T*.05);v=band*(.55+.45*cos(a*2.+4.*n+T*.6));}',
    'else{float sg=floor((a+3.1416)/6.2831*16.);v=band*step(.35,hs(vec2(sg,floor(T*6.))))*(.55+.45*hs(vec2(sg,1.)));}',
    'vec3 c=gm(v);float al=smoothstep(.05,.4,v);',
    'if(RG>2.5&&RG<3.5){float vr=band*(.5+.5*sin(a*6.-T*2.+.6)),vb=band*(.5+.5*sin(a*6.-T*2.-.6));c=vec3(gm(vr).r,c.g,gm(vb).b);al=smoothstep(.05,.4,max(v,max(vr,vb)));}',
    'gl_FragColor=vec4(c*al,al);return;}',
    'float sh=P.z/R.y;vec3 col;if(sh>0.){col=vec3(gm(fld(p+vec2(sh,0.))).r,gm(fld(p)).g,gm(fld(p-vec2(sh,0.))).b);}else col=gm(fld(p));',
    'col+=SN*snw(uv);col+=(hs(gl_FragCoord.xy+fract(T*7.)*91.)-.5)*P.w;gl_FragColor=vec4(col,1.);}'
  ].join('\n');
  var XG = null;
  function xgInit() {
    if (XG !== null) return XG;
    XG = false;
    try {
      var cv = document.createElement('canvas'); cv.width = 64; cv.height = 64;
      var gl = cv.getContext('webgl', { antialias: false, preserveDrawingBuffer: true, premultipliedAlpha: true });
      if (!gl) return XG;
      var mk = function(t, src) { var o = gl.createShader(t); gl.shaderSource(o, src); gl.compileShader(o); return o; };
      var pr = gl.createProgram();
      gl.attachShader(pr, mk(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));
      gl.attachShader(pr, mk(gl.FRAGMENT_SHADER, XFS)); gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return XG;
      gl.useProgram(pr);
      var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      var al = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(al); gl.vertexAttribPointer(al, 2, gl.FLOAT, false, 0, 0);
      var u = {}; ['R', 'T', 'M', 'RG', 'C0', 'C1', 'C2', 'C3', 'P', 'SN'].forEach(function(k) { u[k] = gl.getUniformLocation(pr, k); });
      XG = { cv: cv, gl: gl, u: u };
    } catch (e) { XG = false; }
    return XG;
  }
  var xgTargets = [], xgRunning = false, xgLast = 0;
  var xgIO = window.IntersectionObserver ? new IntersectionObserver(function(es) { es.forEach(function(e) { xgTargets.forEach(function(t) { if (t.cv === e.target) t.vis = e.isIntersecting; }); }); }) : null;
  function xgHex(h) { return [1, 3, 5].map(function(i) { return parseInt(h.slice(i, i + 2), 16) / 255; }); }
  /* paint(canvas, fx) keeps that canvas animated while it is on screen; with
     opts.text the shader only shows through the letters. */
  function xfxPaint(cv, fx, opts) {
    var t = null; xgTargets.forEach(function(x) { if (x.cv === cv) t = x; });
    if (!t) { t = { cv: cv, ctx: cv.getContext('2d'), vis: true }; xgTargets.push(t); if (xgIO) xgIO.observe(cv); }
    t.fx = fx; t.text = opts && opts.text; t.font = opts && opts.font; t.scale = opts && opts.scale; t.seed = (fx.length * 7.3) % 40; t.done = false;
    if (!xgInit()) {
      var f = XFX[fx];
      if (!t.text && cv.parentNode) cv.parentNode.style.background = f.ring ? 'radial-gradient(closest-side, transparent 64%, ' + f.c[2] + ' 70%, transparent 100%)' : 'linear-gradient(135deg,' + f.c.slice(1).join(',') + ')';
      if (t.text) xgDrawText(t, null);
      return;
    }
    if (!xgRunning) { xgRunning = true; requestAnimationFrame(xgFrame); }
  }
  function xgDrawText(t, src) {
    var cv = t.cv, ctx = t.ctx, f = XFX[t.fx];
    ctx.clearRect(0, 0, cv.width, cv.height);
    if (src) ctx.drawImage(src.cv, 0, src.cv.height - cv.height, cv.width, cv.height, 0, 0, cv.width, cv.height);
    else { var g = ctx.createLinearGradient(0, 0, cv.width, 0); f.c.slice(1).forEach(function(c, i) { g.addColorStop(i / 2, c); }); ctx.fillStyle = g; ctx.fillRect(0, 0, cv.width, cv.height); }
    ctx.globalCompositeOperation = 'destination-in';
    ctx.font = t.font; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#000';
    ctx.fillText(t.text, 2 * (cv.width / cv.clientWidth || 1), cv.height * 0.78);
    ctx.globalCompositeOperation = 'source-over';
  }
  function xgFrame(now) {
    xgTargets = xgTargets.filter(function(t) { if (!t.cv.isConnected) { if (xgIO) xgIO.unobserve(t.cv); return false; } return true; });
    if (!xgTargets.length) { xgRunning = false; return; }
    requestAnimationFrame(xgFrame);
    if (document.hidden || now - xgLast < (typeof XQ !== 'undefined' && XQ && XQ.calm ? 66 : 33)) return;
    xgLast = now;
    var G = XG; if (!G) return;
    var gl = G.gl, u = G.u, rm = xmReduced(), dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    xgTargets.forEach(function(t) {
      if (!t.vis || (rm && t.done)) return;
      var r = t.cv.getBoundingClientRect(); if (!r.width || !r.height) return;
      var sc = t.scale || dpr, w = Math.max(2, Math.round(r.width * sc)), h = Math.max(2, Math.round(r.height * sc));
      if (t.cv.width !== w || t.cv.height !== h) { t.cv.width = w; t.cv.height = h; }
      if (G.cv.width < w || G.cv.height < h) { G.cv.width = Math.max(G.cv.width, w); G.cv.height = Math.max(G.cv.height, h); }
      var f = XFX[t.fx]; if (!f) return;
      gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(u.R, w, h); gl.uniform1f(u.T, (rm ? 4 : now / 1000) + t.seed); gl.uniform1f(u.M, f.m); gl.uniform1f(u.RG, f.ring || 0);
      (f.cd && apIsDark() ? f.cd : f.c).forEach(function(c, i) { gl.uniform3fv(u['C' + i], xgHex(c)); }); gl.uniform4fv(u.P, f.p); gl.uniform1f(u.SN, f.sn);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (t.text) xgDrawText(t, G);
      else { t.ctx.clearRect(0, 0, w, h); t.ctx.drawImage(G.cv, 0, G.cv.height - h, w, h, 0, 0, w, h); }
      t.done = true;
    });
  }

  /* ----- falling snow and starlight (profile effects, snowy background) ----- */
  function xmParticles(cv, st, density) {
    var ctx = cv.getContext('2d'), W = 0, H = 0, ps = [];
    function reset() { var r = cv.getBoundingClientRect(); W = cv.width = Math.round(r.width); H = cv.height = Math.round(r.height); var n = Math.min(260, Math.round(W * H / density)); ps = []; for (var i = 0; i < n; i++) ps.push({ x: Math.random() * W, y: Math.random() * H, r: .8 + Math.random() * 2.2, s: .25 + Math.random() * .7, w: Math.random() * 6.28, p: Math.random() * 6.28 }); }
    if (window.ResizeObserver) new ResizeObserver(reset).observe(cv);
    reset();
    (function tick(t) {
      if (!cv.isConnected) return;
      requestAnimationFrame(tick);
      if (document.hidden) return;
      if (typeof XQ !== 'undefined' && XQ && XQ.calm && (st.f = (st.f || 0) + 1) % 2) return;
      ctx.clearRect(0, 0, W, H);
      if (!st.kind || !W) return;
      var rm = xmReduced();
      for (var i = 0; i < ps.length; i++) {
        var q = ps[i];
        if (st.kind === 'stars') {
          var a = rm ? .8 : .5 + .5 * Math.sin(t / 400 + q.p), s = q.r * 1.5 * a + .5;
          ctx.fillStyle = 'rgba(255,236,170,' + (a * .9).toFixed(2) + ')'; ctx.beginPath();
          ctx.moveTo(q.x, q.y - s * 2); ctx.lineTo(q.x + s * .5, q.y - s * .5); ctx.lineTo(q.x + s * 2, q.y); ctx.lineTo(q.x + s * .5, q.y + s * .5);
          ctx.lineTo(q.x, q.y + s * 2); ctx.lineTo(q.x - s * .5, q.y + s * .5); ctx.lineTo(q.x - s * 2, q.y); ctx.lineTo(q.x - s * .5, q.y - s * .5); ctx.fill();
          continue;
        }
        var k = st.kind;
        if (k === 'bubbles' || k === 'embers') {
          if (!rm) { q.y -= q.s * (k === 'embers' ? 1.3 : .8); q.x += Math.sin(t / 700 + q.w) * (k === 'embers' ? .6 : .35); if (q.y < -6) { q.y = H + 6; q.x = Math.random() * W; } }
          if (k === 'bubbles') { ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(q.x, q.y, q.r * 2.2, 0, 6.283); ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect(q.x - q.r * .9, q.y - q.r * .9, 1.6, 1.6); }
          else { var life = Math.max(0, Math.min(1, q.y / H)); ctx.fillStyle = 'rgba(255,' + Math.round(120 + 100 * life) + ',40,' + (.25 + .7 * life).toFixed(2) + ')'; ctx.beginPath(); ctx.arc(q.x, q.y, q.r * .8, 0, 6.283); ctx.fill(); }
          continue;
        }
        if (k === 'leaves' || k === 'petals') {
          if (!rm) { q.y += q.s * .9; q.x += Math.sin(t / 900 + q.w) * .8; if (q.y > H + 10) { q.y = -10; q.x = Math.random() * W; } }
          ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(rm ? q.w : t / 700 + q.w);
          ctx.fillStyle = k === 'leaves' ? ['rgba(234,88,12,.8)', 'rgba(217,119,6,.8)', 'rgba(185,28,28,.72)', 'rgba(161,98,7,.8)'][Math.floor(q.p) % 4] : ['rgba(249,168,212,.85)', 'rgba(251,207,232,.9)', 'rgba(244,114,182,.75)'][Math.floor(q.p) % 3];
          ctx.beginPath(); ctx.ellipse(0, 0, q.r * 2.4, q.r * 1.15, 0, 0, 6.283); ctx.fill(); ctx.restore();
          continue;
        }
        if (k === 'motes') {
          if (!rm) { q.y -= q.s * .25; q.x += Math.sin(t / 1600 + q.w) * .3; if (q.y < -6) { q.y = H + 6; q.x = Math.random() * W; } }
          ctx.fillStyle = 'rgba(250,204,21,' + (.3 + .3 * Math.sin(t / 900 + q.p)).toFixed(2) + ')'; ctx.beginPath(); ctx.arc(q.x, q.y, q.r * .9, 0, 6.283); ctx.fill();
          continue;
        }
        if (k === 'fireflies') {
          if (!rm) { q.x += Math.sin(t / 1500 + q.w) * .5; q.y += Math.cos(t / 1300 + q.p) * .4; q.x = (q.x + W) % W; q.y = (q.y + H) % H; }
          var g = rm ? .7 : .45 + .55 * Math.max(0, Math.sin(t / 500 + q.p * 3));
          ctx.fillStyle = 'rgba(214,255,120,' + (g * .22).toFixed(2) + ')'; ctx.beginPath(); ctx.arc(q.x, q.y, q.r * 3.2, 0, 6.283); ctx.fill();
          ctx.fillStyle = 'rgba(240,255,170,' + g.toFixed(2) + ')'; ctx.beginPath(); ctx.arc(q.x, q.y, q.r * .9, 0, 6.283); ctx.fill();
          continue;
        }
        if (k === 'confetti') {
          if (!rm) { q.y += q.s * 1.4; q.x += Math.sin(t / 600 + q.w) * .6; if (q.y > H + 6) { q.y = -6; q.x = Math.random() * W; } }
          ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(rm ? q.w : t / 300 + q.w); ctx.fillStyle = ['#ff4d6d', '#ffd166', '#06d6a0', '#4cc9f0', '#95aaee'][Math.floor(q.p) % 5]; ctx.fillRect(-q.r * 1.4, -q.r * .6, q.r * 2.8, q.r * 1.2); ctx.restore();
          continue;
        }
        if (k === 'glitter') {
          var tw = rm ? .8 : Math.max(0, Math.sin(t / 260 + q.p * 2));
          ctx.fillStyle = ['rgba(255,214,102,', 'rgba(255,170,220,', 'rgba(170,220,255,', 'rgba(255,255,255,'][Math.floor(q.p) % 4] + tw.toFixed(2) + ')';
          ctx.beginPath(); ctx.arc(q.x, q.y, q.r * .75 * (.4 + tw), 0, 6.283); ctx.fill();
          continue;
        }
        if (!rm) { q.y += q.s; q.x += Math.sin(t / 1200 + q.w) * .3; if (q.y > H + 4) { q.y = -4; q.x = Math.random() * W; } }
        ctx.fillStyle = st.color || 'rgba(255,255,255,.7)'; ctx.beginPath(); ctx.arc(q.x, q.y, q.r * (st.scale || 1), 0, 6.283); ctx.fill();
      }
    })(0);
    return st;
  }

  /* ----- picture effects and name styles ----- */
  var XFL = 'M0 -6V6M-5.2 -3 5.2 3M-5.2 3 5.2 -3';
  function xmRing(n, rad, fn) { var out = ''; for (var i = 0; i < n; i++) { var a = i / n * 6.283; out += fn(44 + rad * Math.cos(a), 44 + rad * Math.sin(a), i, a); } return out; }
  var XDECO = {
    none: { n: 'None' },
    glow: { n: 'Glow', cls: 'xd-glow' },
    spin: { n: 'Spin Ring', cls: 'xd-spin' },
    flames: { n: 'Flames', shader: 'flame' },
    halo: { n: 'Plasma Halo', shader: 'r_halo' },
    chromaring: { n: 'Chroma Ring', shader: 'r_chroma' },
    toxic: { n: 'Toxic Aura', shader: 'r_toxic' },
    chrome: { n: 'Liquid Chrome', shader: 'r_chrome' },
    glitch: { n: 'Glitch Halo', shader: 'r_glitch' },
    hat: { n: 'Santa Hat', fest: 1, svg: '<g transform="translate(46 -6) rotate(24)"><path d="M-26 14 C-20 -18 10 -30 30 -8 C22 -6 18 2 16 14Z" fill="#d62839"/><path d="M-26 14 C-20 -18 10 -30 30 -8" fill="none" stroke="#a4161a" stroke-width="3" opacity=".5"/><rect x="-31" y="10" width="52" height="13" rx="6.5" fill="#fff"/><circle cx="31" cy="-9" r="7" fill="#fff"/></g>' },
    snow: { n: 'Snow Orbit', fest: 1, svg: '<g class="xd-ring">' + xmRing(8, 52, function(x, y, i) { return '<g transform="translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ') scale(' + (i % 2 ? .7 : 1) + ')"><path d="' + XFL + '" stroke="#fff" stroke-width="2" stroke-linecap="round"/></g>'; }) + '</g>' },
    wreath: { n: 'Holly Wreath', fest: 1, svg: xmRing(18, 48, function(x, y, i, a) { return '<ellipse cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" rx="9" ry="4.5" fill="' + (i % 2 ? '#2f7a57' : '#3fa36f') + '" transform="rotate(' + (a * 57.3 + 90).toFixed(0) + ' ' + x.toFixed(1) + ' ' + y.toFixed(1) + ')"/>'; }) + [0, 6, 12].map(function(i) { var a = i / 18 * 6.283 + .3; return '<circle cx="' + (44 + 48 * Math.cos(a)).toFixed(1) + '" cy="' + (44 + 48 * Math.sin(a)).toFixed(1) + '" r="4" fill="#e5383b"/>'; }).join('') },
    lights: { n: 'Fairy Lights', fest: 1, svg: '<circle cx="44" cy="44" r="50" fill="none" stroke="#1f3d2c" stroke-width="2"/>' + xmRing(12, 50, function(x, y, i) { var c = ['#ffd166', '#ff6b6b', '#6fdc9a', '#7cc4ff'][i % 4]; return '<circle class="xd-bulb" style="animation-delay:' + (i * .23).toFixed(2) + 's" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="4.6" fill="' + c + '"/><circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="9" fill="' + c + '" opacity=".18"/>'; }) },
    frost: { n: 'Frost Aura', fest: 1, cls: 'xd-frost', svg: [20, 110, 200, 290].map(function(a) { return '<g transform="translate(' + (44 + 54 * Math.cos(a / 57.3)).toFixed(1) + ' ' + (44 + 54 * Math.sin(a / 57.3)).toFixed(1) + ')"><path d="' + XFL + '" stroke="#e0f2ff" stroke-width="1.6" stroke-linecap="round"/></g>'; }).join('') },
    krampus: { n: 'Krampus', fest: 1, cls: 'xd-krampus', svg: '<defs><linearGradient id="xkH" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#2b1d14"/><stop offset="1" stop-color="#a07a52"/></linearGradient></defs>' +
      '<g id="xkL"><path d="M28 14 C16 4 4 2 -4 -14 C-8 0 2 14 20 24 Z" fill="url(#xkH)"/><path d="M8 -2 L14 6 M2 -8 L8 2 M16 6 L20 12" stroke="#1a110b" stroke-width="1.6" opacity=".55"/></g>' +
      '<use href="#xkL" transform="translate(88 0) scale(-1 1)"/>' +
      '<g fill="none" stroke="#9ca3af" stroke-width="2.6">' + [40, 58, 76, 94, 112, 130].map(function(d, i) { var a = d / 57.3, x = 44 + 50 * Math.cos(a), y = 44 + 50 * Math.sin(a); return '<ellipse cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" rx="6" ry="3.6" transform="rotate(' + (d + 90 + (i % 2 ? 60 : 0)) + ' ' + x.toFixed(1) + ' ' + y.toFixed(1) + ')"/>'; }).join('') + '</g>' +
      '<g transform="translate(44 99)"><path d="M-7 4 C-7 -6 7 -6 7 4 Z" fill="#c9971c"/><circle cy="5" r="2" fill="#7a5a10"/></g>' }
  };
  var XNAMES = { plain: { n: 'Plain' }, plasma: { n: 'Plasma', fx: 'plasma' }, chroma: { n: 'Chroma Waves', fx: 'chroma' }, metal: { n: 'Soft Metal', fx: 'metal' }, mosaic: { n: 'Mosaic', fx: 'mosaic' }, bubble: { n: 'Bubble Wrap', fx: 'bubble' }, molten: { n: 'Molten', fx: 'molten' }, errors: { n: 'Soft Errors', fx: 'errors' }, pool: { n: 'Pool', fx: 'pool' }, frost: { n: 'Frosted', fx: 'frost', fest: 1 }, candy: { n: 'Candy Cane', fx: 'candy', fest: 1 }, gold: { n: 'Gold Tinsel', fx: 'tinsel', fest: 1 }, jingle: { n: 'Jingle', fest: 1 } };
  var XEFFECTS = { none: 'None', bubbles: 'Bubbles', embers: 'Embers', fireflies: 'Fireflies', confetti: 'Confetti', glitter: 'Glitter', snow: 'Snowfall', stars: 'Starlight' };
  function xmDeco(el, k) {
    var d = XDECO[k] && XDECO[k].fest ? XDECO[k] : XDECO.none;
    el.className = 'xc-deco' + (d.cls ? ' ' + d.cls : '');
    el.innerHTML = d.svg ? '<svg viewBox="-14 -14 116 116" aria-hidden="true">' + d.svg + '</svg>' : '';
    if (d.shader) { var c = document.createElement('canvas'); c.style.cssText = 'position:absolute;inset:-4px;width:calc(100% + 8px);height:calc(100% + 8px)'; el.appendChild(c); xfxPaint(c, d.shader); }
  }
  /* a display name in a shader style: the real text stays for screen readers */
  function xmName(el, text, style, px) {
    el.textContent = '';
    var s = XNAMES[style] || XNAMES.plain;
    el.className = el.className.replace(/\bns-\w+/g, '').trim();
    if (style === 'jingle') { el.classList.add('ns-jingle'); Array.prototype.forEach.call(String(text), function(ch, i) { var sp = document.createElement('span'); sp.textContent = ch === ' ' ? ' ' : ch; sp.style.animationDelay = ((i * 0.11) % .7).toFixed(2) + 's'; el.appendChild(sp); }); return; }
    if (!s.fx) { el.textContent = text; return; }
    var sr = document.createElement('span'); sr.className = 'sr-only'; sr.textContent = text; sr.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)'; el.appendChild(sr);
    var cv = document.createElement('canvas'); cv.setAttribute('aria-hidden', 'true'); cv.style.cssText = 'display:block;max-width:100%;';
    el.appendChild(cv);
    var size = px || 23;
    var place = function() {
      var m = document.createElement('canvas').getContext('2d'); var font = '800 ' + size + 'px Poppins, -apple-system, sans-serif'; m.font = font;
      var w = Math.ceil(m.measureText(text).width) + 6, h = Math.ceil(size * 1.32);
      cv.style.width = w + 'px'; cv.style.height = h + 'px'; cv.style.aspectRatio = w + ' / ' + h; cv.style.height = 'auto';
      var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      xfxPaint(cv, XFX['t_' + s.fx] ? 't_' + s.fx : s.fx, { text: text, font: '800 ' + Math.round(size * dpr) + 'px Poppins, -apple-system, sans-serif' });
    };
    place();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(place);
  }

  /* ----- the 25 rewards ----- */
  var XREW = [];
  ['snowfall', 'aurora', 'candy', 'ember', 'tinsel', 'frost'].forEach(function(k) { XREW.push({ id: 'b-' + k, kind: 'Profile banner', n: XFX[k].n, t: 'banner', v: k }); });
  ['hat', 'snow', 'wreath', 'lights', 'frost', 'krampus'].forEach(function(k) { XREW.push({ id: 'd-' + k, kind: 'Profile picture effect', n: XDECO[k].n, t: 'deco', v: k }); });
  ['frost', 'candy', 'gold', 'jingle'].forEach(function(k) { XREW.push({ id: 'n-' + k, kind: 'Name style', n: XNAMES[k].n, t: 'name', v: k }); });
  XREW.push({ id: 'e-snow', kind: 'Profile effect', n: 'Snowfall', t: 'effect', v: 'snow' }, { id: 'e-stars', kind: 'Profile effect', n: 'Starlight', t: 'effect', v: 'stars' });
  [['a-snow', 'Snowy background', 'snow', 'on'], ['a-fest', 'Festive timetable colours', 'tt', 'fest'], ['a-wint', 'Winter timetable colours', 'tt', 'wint'], ['a-tw', 'Twinkling lesson cards', 'cards', 'tw'], ['a-fr', 'Frosted lesson cards', 'cards', 'fr'], ['a-garl', 'Garland', 'garland', 'on'], ['a-tree', 'Christmas Today', 'tree', 'on']].forEach(function(a) { XREW.push({ id: a[0], kind: 'App look', n: a[1], t: 'look', v: [a[2], a[3]] }); });
  var XDAYS = XREW.length; // 25: December 1 to 25
  function xmRew(id) { for (var i = 0; i < XREW.length; i++) if (XREW[i].id === id) return XREW[i]; return null; }

  /* ----- event state ----- */
  function xmNow() { return new Date(); }
  function xmEvent() {
    var d = xmNow(), m = d.getMonth(), y = m === 11 ? d.getFullYear() : d.getFullYear() - 1;
    var active = m === 11 || (m === 0 && d.getDate() <= 6);
    return { active: active, year: y, open: m === 11 ? Math.min(XDAYS, d.getDate()) : XDAYS };
  }
  function xmRng(seed) { var s = (seed % 2147483646) + 1; return function() { s = s * 16807 % 2147483647; return (s - 1) / 2147483646; }; }
  function xmShuffle(a, r) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function xmState() {
    var ev = xmEvent();
    var s = settings.advent;
    if (!s || typeof s !== 'object' || s.y !== ev.year) {
      var u = loadUser(), id = (u && u.profile && u.profile.id) || String(Math.random()), h = 7;
      for (var i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 2147483000;
      s = settings.advent = { y: ev.year, seed: (h + ev.year * 101) % 2147483000 || 99, got: {}, snooze: '' };
    }
    if (!s.got || typeof s.got !== 'object') s.got = {};
    return s;
  }
  /* everyone has the same 25 rewards, each person in their own order */
  function xmOrder() { var s = xmState(); return xmShuffle(XREW.map(function(r) { return r.id; }), xmRng(s.seed)); }
  function xmSlots() { var s = xmState(), a = []; for (var i = 1; i <= XDAYS; i++) a.push(i); return xmShuffle(a, xmRng(s.seed + 17)); }
  function xmRewardFor(day) {
    var s = xmState(); if (s.got[day]) return xmRew(s.got[day]);
    var owned = {}; Object.keys(s.got).forEach(function(d) { owned[s.got[d]] = 1; });
    var rest = xmOrder().filter(function(id) { return !owned[id]; });
    var unopened = []; for (var d = 1; d <= XDAYS; d++) if (!s.got[d]) unopened.push(d);
    return xmRew(rest[unopened.indexOf(day)]);
  }
  function xmWaiting() { var ev = xmEvent(); if (!ev.active) return []; var s = xmState(), out = []; for (var d = 1; d <= ev.open; d++) if (!s.got[d]) out.push(d); return out; }
  function xmOwned(id) { var a = settings.advent; if (!a || !a.got) return false; for (var d in a.got) if (a.got[d] === id) return true; return false; }
  function xmGiftColor(day) { return ['red', 'green', 'blue'][Math.floor(xmRng(xmState().seed + day * 13)() * 3)]; }
  function xmTodayKey() { var d = xmNow(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function xmBadges() {
    var out = [], a = settings.advent;
    if (a && a.got && Object.keys(a.got).length >= XDAYS) out.push('advent-' + a.y);
    return out;
  }
  function xmBadgeLabel(b) { var m = /^advent-(\d{4})$/.exec(b); return m ? 'Advent ' + m[1] : ''; }

  /* ----- festive looks ----- */
  var XM_FEST = ['#c1121f', '#2f7a57', '#8a6508', '#9d174d', '#1b5e45', '#a4161a', '#3c6e47', '#7a4b0a'];
  var XM_WINT = ['#cfe8ff', '#dbe4f0', '#d8e0f9', '#bfe4ff', '#e8f1f8', '#d6f0ff'];
  function xmFx() { var a = ap(); if (!a.fx || typeof a.fx !== 'object') a.fx = {}; return a.fx; }
  function xmLookOn(key, val) { if (!XREW) return false; var fx = (settings.appearance && settings.appearance.fx) || {}; if (fx[key] !== val) return false; var r = null; XREW.forEach(function(x) { if (x.t === 'look' && x.v[0] === key && x.v[1] === val) r = x; }); return !!(r && xmOwned(r.id)); }
  function ttLessonColor(entry) {
    var pal = xmLookOn('tt', 'fest') ? XM_FEST : xmLookOn('tt', 'wint') ? XM_WINT : null;
    if (!pal || !entry) return ttColorFor(entry);
    var n = ttPlainText(entry.subject || ''), h = 0; for (var i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) % 9973;
    return pal[h % pal.length];
  }
  var xmSnowSt = null, xmSnowCv = null;
  function xmGarlandSvg(cls) {
    var g = '<path d="M0 6 Q 37.5 22 75 6 T 150 6 T 225 6 T 300 6 T 375 6 T 450 6 T 525 6 T 600 6" fill="none" stroke="#2f7a57" stroke-width="5" stroke-dasharray="3 2"/>';
    for (var i = 0; i < 16; i++) { var x = 18 + i * 37.5, y = 6 + 12 * Math.abs(Math.sin((x / 75) * Math.PI)); g += '<circle class="xm-bulb" style="animation-delay:' + (i * .19).toFixed(2) + 's" cx="' + x + '" cy="' + (y + 3).toFixed(1) + '" r="4" fill="' + ['#ffd166', '#ff6b6b', '#6fdc9a', '#7cc4ff'][i % 4] + '"/>'; }
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('class', 'xm-garl ' + cls); s.setAttribute('viewBox', '0 0 600 24'); s.setAttribute('preserveAspectRatio', 'none'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = g; return s;
  }
  function xmApplyLooks() {
    var b = document.body;
    b.setAttribute('data-ttpal', xmLookOn('tt', 'fest') ? 'fest' : xmLookOn('tt', 'wint') ? 'wint' : '');
    var fxs = (settings.appearance && settings.appearance.fx) || {};
    b.setAttribute('data-cardfx', XCARDFX[fxs.cards] ? fxs.cards : xmLookOn('cards', 'tw') ? 'tw' : xmLookOn('cards', 'fr') ? 'fr' : '');
    var bgId = XBG.indexOf('bg_' + fxs.bg) >= 0 ? 'bg_' + fxs.bg : '', host = document.querySelector('.bg'), bgc = document.getElementById('xmBg');
    if (bgId && host) { if (!bgc) { bgc = document.createElement('canvas'); bgc.id = 'xmBg'; bgc.setAttribute('aria-hidden', 'true'); host.appendChild(bgc); } xfxPaint(bgc, bgId, { scale: typeof XQ !== 'undefined' && XQ && XQ.calm ? .22 : .34 }); }
    else if (bgc) bgc.remove();
    b.setAttribute('data-garland', xmLookOn('garland', 'on') ? 'on' : '');
    if (xmLookOn('garland', 'on') && !document.querySelector('.xm-garl')) {
      var hd = document.querySelector('header'); if (hd) { if (getComputedStyle(hd).position === 'static') hd.style.position = 'relative'; hd.appendChild(xmGarlandSvg('top')); }
      var tb = document.querySelector('.tabs-bottom'); if (tb) tb.appendChild(xmGarlandSvg('tabs'));
    }
    var snow = xmLookOn('snow', 'on') && !xmReduced();
    if (snow && !xmSnowCv) { xmSnowCv = document.createElement('canvas'); xmSnowCv.id = 'xmSnow'; xmSnowCv.setAttribute('aria-hidden', 'true'); document.body.appendChild(xmSnowCv); xmSnowSt = xmParticles(xmSnowCv, { kind: 'snow', scale: .8 }, 15000); }
    if (xmSnowSt) { xmSnowSt.kind = snow ? 'snow' : ''; xmSnowSt.color = apIsDark() ? 'rgba(255,255,255,.75)' : 'rgba(150,182,232,.8)'; }
  }
  var XM_TREE = '<ellipse cx="45" cy="104" rx="30" ry="5" fill="rgba(0,0,0,.18)"/><rect x="40" y="88" width="10" height="16" rx="2" fill="#7a4b0a"/>' + [[45, 20, 30, 50, '#2f7a57'], [45, 38, 36, 70, '#3fa36f'], [45, 56, 42, 92, '#2f7a57']].map(function(t) { return '<path d="M' + t[0] + ' ' + t[1] + ' L' + (t[0] + t[2]) + ' ' + t[3] + ' L' + (t[0] - t[2]) + ' ' + t[3] + 'Z" fill="' + t[4] + '"/><path d="M' + t[0] + ' ' + t[1] + ' L' + (t[0] - t[2]) + ' ' + t[3] + ' L' + t[0] + ' ' + t[3] + 'Z" fill="rgba(0,0,0,.14)"/>'; }).join('') + [[38, 48, '#ffd166'], [55, 62, '#ff6b6b'], [33, 72, '#7cc4ff'], [52, 80, '#ffd166'], [42, 86, '#6fdc9a'], [60, 88, '#ff6b6b']].map(function(b, i) { return '<circle class="xm-bulb" style="animation-delay:' + (i * .3) + 's" cx="' + b[0] + '" cy="' + b[1] + '" r="3.2" fill="' + b[2] + '"/>'; }).join('') + '<path class="xm-bulb" d="M45 6l3 7 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z" fill="#f2c14e"/>';
  function xmTodayHero(hero) {
    if (!hero || !xmLookOn('tree', 'on')) return;
    hero.classList.add('td-xmas');
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('class', 'xm-tree'); s.setAttribute('viewBox', '0 0 90 110'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = XM_TREE; hero.appendChild(s);
  }

