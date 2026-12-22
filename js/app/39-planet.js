/** The 3D planet on the Welcome screen: a lit sphere with a ring in raw WebGL (no library). It draws only while
    it is on screen, stops when the app is hidden, and stands still when the device asks for less motion.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

  function nsPlanet(cv) {
    if (!cv || cv.__planet) return;
    var gl = null; try { gl = cv.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true }); } catch (e) {}
    if (!gl) { cv.classList.add('ns-planet-off'); return; } /* no WebGL: the CSS fallback disc shows instead */
    var st = cv.__planet = { raf: 0, visible: false, t: 0.6, last: 0 };
    var vs = 'attribute vec3 p;attribute vec3 n;uniform mat4 m;uniform mat4 pr;varying vec3 vn;varying vec3 vp;void main(){vec4 w=m*vec4(p,1.);vp=w.xyz;vn=mat3(m)*n;gl_Position=pr*w;}';
    var fs = 'precision mediump float;varying vec3 vn;varying vec3 vp;uniform vec3 c1;uniform vec3 c2;uniform float ring;void main(){vec3 N=normalize(vn);if(ring>.5&&!gl_FrontFacing)N=-N;vec3 L=normalize(vec3(-.55,.7,.6));float d=ring>.5?abs(dot(N,L)):max(dot(N,L),0.);vec3 V=normalize(-vp);float rim=pow(1.-max(dot(N,V),0.),2.5);float h=clamp(vp.y*.6+.5,0.,1.);vec3 base=mix(c2,c1,h);vec3 col=base*(.28+ring*.4+.8*d)+rim*vec3(.55,.62,.9)*(1.-ring)*.6;float sp=pow(max(dot(reflect(-L,N),V),0.),24.)*.25*(1.-ring);gl_FragColor=vec4(col+sp,1.);}';
    function sh(t, s) { var o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; }
    var pg = gl.createProgram(); gl.attachShader(pg, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pg, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pg); gl.useProgram(pg);
    function mesh(pos, nor, idx) {
      var b = [gl.createBuffer(), gl.createBuffer(), gl.createBuffer()];
      gl.bindBuffer(gl.ARRAY_BUFFER, b[0]); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pos), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, b[1]); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(nor), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b[2]); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
      return { b: b, n: idx.length };
    }
    var sp = [], sn = [], si = [], R = 0.62, la = 40, lo = 56, i, j;
    for (i = 0; i <= la; i++) { var th = i / la * Math.PI; for (j = 0; j <= lo; j++) { var f0 = j / lo * 2 * Math.PI, x = Math.sin(th) * Math.cos(f0), y = Math.cos(th), z = Math.sin(th) * Math.sin(f0); sp.push(x * R, y * R, z * R); sn.push(x, y, z); } }
    for (i = 0; i < la; i++) for (j = 0; j < lo; j++) { var a = i * (lo + 1) + j, b2 = a + lo + 1; si.push(a, b2, a + 1, b2, b2 + 1, a + 1); }
    var rp = [], rn = [], ri = [], seg = 96, r0 = 0.82, r1 = 1.12;
    for (j = 0; j <= seg; j++) { var f1 = j / seg * 2 * Math.PI, c = Math.cos(f1), s = Math.sin(f1); rp.push(c * r0, 0, s * r0, c * r1, 0, s * r1); rn.push(0, 1, 0, 0, 1, 0); }
    for (j = 0; j < seg; j++) { var q = j * 2; ri.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    var sphere = mesh(sp, sn, si), ringM = mesh(rp, rn, ri);
    var lp = gl.getAttribLocation(pg, 'p'), ln = gl.getAttribLocation(pg, 'n'), um = gl.getUniformLocation(pg, 'm'), upr = gl.getUniformLocation(pg, 'pr'),
      uc1 = gl.getUniformLocation(pg, 'c1'), uc2 = gl.getUniformLocation(pg, 'c2'), ur = gl.getUniformLocation(pg, 'ring');
    var fo = 1 / Math.tan(0.42), nr = 0.1, fr = 10;
    gl.uniformMatrix4fv(upr, false, [fo, 0, 0, 0, 0, fo, 0, 0, 0, 0, (fr + nr) / (nr - fr), -1, 0, 0, 2 * fr * nr / (nr - fr), 0]);
    function mul(A, B) { var o = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]; for (var r = 0; r < 4; r++) for (var cc = 0; cc < 4; cc++) for (var k = 0; k < 4; k++) o[cc * 4 + r] += A[k * 4 + r] * B[cc * 4 + k]; return o; }
    function rx(v) { return [1, 0, 0, 0, 0, Math.cos(v), Math.sin(v), 0, 0, -Math.sin(v), Math.cos(v), 0, 0, 0, 0, 1]; }
    function ry(v) { return [Math.cos(v), 0, -Math.sin(v), 0, 0, 1, 0, 0, Math.sin(v), 0, Math.cos(v), 0, 0, 0, 0, 1]; }
    function rz(v) { return [Math.cos(v), Math.sin(v), 0, 0, -Math.sin(v), Math.cos(v), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; }
    var tr = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -3.3, 1];
    gl.enable(gl.DEPTH_TEST);
    function draw(m, M, c1, c2, ring) {
      gl.uniformMatrix4fv(um, false, M); gl.uniform3fv(uc1, c1); gl.uniform3fv(uc2, c2); gl.uniform1f(ur, ring);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.b[0]); gl.enableVertexAttribArray(lp); gl.vertexAttribPointer(lp, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.b[1]); gl.enableVertexAttribArray(ln); gl.vertexAttribPointer(ln, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.b[2]); gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0);
    }
    var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
    function calm() { return mq.matches || document.body.classList.contains('reduce-motion'); }
    function size() {
      var w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, 2); if (!w || !h) return false;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); gl.viewport(0, 0, cv.width, cv.height); }
      return true;
    }
    function frame(now) {
      st.raf = 0; if (!size()) return;
      var dt = st.last ? Math.min((now - st.last) / 1000, .05) : 0; st.last = now;
      if (!calm()) st.t += dt * 0.35;
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      var base = mul(tr, mul([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, Math.sin(st.t * 1.3) * 0.03, 0, 1], mul(rz(-0.38), rx(0.32))));
      draw(sphere, mul(base, ry(st.t)), [0.42, 0.55, 0.98], [0.10, 0.17, 0.55], 0);
      draw(ringM, mul(base, ry(-st.t * 0.5)), [0.88, 0.80, 0.64], [0.70, 0.60, 0.42], 1);
      if (st.visible && !calm() && !document.hidden) st.raf = requestAnimationFrame(frame);
    }
    function kick() { if (!st.raf && st.visible && !document.hidden) { st.last = 0; st.raf = requestAnimationFrame(frame); } }
    if ('IntersectionObserver' in window) new IntersectionObserver(function(es) { st.visible = es[0].isIntersecting; kick(); }).observe(cv);
    else { st.visible = true; kick(); }
    document.addEventListener('visibilitychange', kick);
    if (mq.addEventListener) mq.addEventListener('change', kick);
  }
  Array.prototype.forEach.call(document.querySelectorAll('canvas.ns-planet'), nsPlanet);
