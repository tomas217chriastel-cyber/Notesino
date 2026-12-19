export async function trace(sub, user, pass) {
  const jar = new CookieJar(); const base = 'https://' + sub + '.edupage.org';
  let res = await jarFetch(jar, base + '/login/?cmd=MainLogin'); const html = await res.text();
  console.log('login page', res.status, 'csrf?', html.includes('"csrftoken":"'), 'len', html.length);
  const tb = await encodeRpcBody({ username: user, edupage: '' });
  res = await jarFetch(jar, base + '/login/?cmd=MainLogin&akcia=getToken', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: tb });
  const tt = await res.text(); let tj; try { tj = JSON.parse(decodeRpcResponse(tt)); } catch (e) { console.log('getToken raw', res.status, tt.slice(0, 300)); return; }
  console.log('getToken', res.status, JSON.stringify(tj).slice(0, 300));
  if (!tj.token) return;
  const lb = await encodeRpcBody({ username: user, password: pass, userToken: tj.token, edupage: '', ctxt: '', tu: null, gu: null, au: null });
  res = await jarFetch(jar, base + '/login/?cmd=MainLogin&akcia=login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: lb });
  const lt = await res.text(); try { console.log('login', res.status, JSON.stringify(JSON.parse(decodeRpcResponse(lt))).slice(0, 400)); } catch (e) { console.log('login raw', res.status, lt.slice(0, 300)); }
}
