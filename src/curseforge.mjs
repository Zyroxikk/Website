const response = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

export async function curseForge(request, url) {
  if (request.method !== 'GET') return response({ error: 'Nieobsługiwana metoda.' }, 405);
  const version = url.searchParams.get('version') ?? '';
  const loader = { forge: '1', fabric: '4' }[url.searchParams.get('loader')];
  if (!loader || !/^\d+(?:\.\d+){1,2}$/.test(version)) return response({error:'Nieprawidłowy profil gry.'}, 400);
  const key = process.env.CURSEFORGE_API_KEY?.trim();
  if (!key) return response({ error: 'Operator AmyClient Hub nie skonfigurował dostępu do API CurseForge.' }, 503);
  const project = url.searchParams.get('project');
  const query = (url.searchParams.get('query') ?? '').trim().slice(0, 100);
  if (project !== null && !/^\d{1,10}$/.test(project)) return response({ error:'Nieprawidłowy projekt.' }, 400);
  const path = project ? `/v1/mods/${project}/files` : '/v1/mods/search';
  const upstream = new URL('https://api.curseforge.com' + path);
  upstream.searchParams.set('gameVersion', version);
  upstream.searchParams.set('modLoaderType', loader);
  upstream.searchParams.set('pageSize', project ? '25' : '30');
  if (!project) {
    upstream.searchParams.set('gameId', '432');
    upstream.searchParams.set('classId', '6');
    upstream.searchParams.set('searchFilter', query);
  }
  try {
    const result = await fetch(upstream, { headers: {'x-api-key':key}, redirect:'error', signal:AbortSignal.timeout(7000) });
    if (!result.ok) return response({ error:'Katalog CurseForge jest niedostępny.' }, 503);
    const { data } = await result.json();
    if (project) return response({ files: data.map(file => ({
      url: file.downloadUrl, name: file.fileName, size: file.fileLength,
      sha1: file.hashes?.find(hash => hash.algo === 1)?.value,
      required: (file.dependencies ?? []).filter(dep => dep.relationType === 3).map(dep => dep.modId),
    })) });
    return response({ projects: data.map(mod => ({
      projectId:String(mod.id), slug:mod.slug, title:mod.name, description:mod.summary,
      iconUrl:null, downloads:mod.downloadCount, categories:mod.categories?.map(category => category.name) ?? [],
    })) });
  } catch { return response({ error:'Brak połączenia z CurseForge.' }, 503); }
}
