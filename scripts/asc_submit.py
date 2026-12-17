"""App Store Connect helper for the 1.0 resubmission, run from GitHub Actions.

Modes (first argument):
  inspect  read-only: prints the app, the latest builds, the 1.0 version, its texts, the review
           notes (never the demo password), screenshot sets and open review submissions.
  apply    attaches the newest valid build to the editable version and writes the description and
           review notes from docs/appstore_submission_v1.0.md. Demo sign-in details are left as
           they are.
  shots    replaces the screenshots of each existing iPhone display type with the PNGs in
           store-shots/<display type>/ (sorted by name).
  submit   adds the version to a review submission and submits it.

The API key is read from AuthKey_<id>.p8 in $KEY_DIR; it is never printed.
"""
import hashlib, json, os, re, sys, time
import jwt, requests

API = 'https://api.appstoreconnect.apple.com/v1'
BUNDLE = 'jo.shaneek.inzal'
KEY_ID, ISSUER = os.environ['ASC_KEY_ID'], os.environ['ASC_ISSUER_ID']
with open(os.path.join(os.environ['KEY_DIR'], f'AuthKey_{KEY_ID}.p8')) as f:
    KEY = f.read()


def token():
    now = int(time.time())
    return jwt.encode({'iss': ISSUER, 'iat': now, 'exp': now + 1000, 'aud': 'appstoreconnect-v1'}, KEY,
                      algorithm='ES256', headers={'kid': KEY_ID, 'typ': 'JWT'})


def call(method, path, body=None, params=None, ok=(200, 201, 204)):
    url = path if path.startswith('http') else API + path
    r = requests.request(method, url, params=params, json=body,
                         headers={'Authorization': f'Bearer {token()}', 'Content-Type': 'application/json'})
    if r.status_code not in ok:
        sys.exit(f'{method} {path} -> {r.status_code}: {r.text[:1500]}')
    return r.json() if r.text else {}


def notes_and_description():
    text = open('docs/appstore_submission_v1.0.md', encoding='utf-8').read()
    notes = text.split('## Notes for Review (App Review Information → Notes)', 1)[1].split('Demo account:', 1)[0].strip()
    desc = text.split('## Description (English)', 1)[1].split('## What', 1)[0].strip()
    return notes, desc


def app_id():
    data = call('GET', '/apps', params={'filter[bundleId]': BUNDLE})['data']
    if not data:
        sys.exit('app not found')
    return data[0]['id']


def editable_version(app):
    vs = call('GET', f'/apps/{app}/appStoreVersions', params={'filter[platform]': 'IOS', 'limit': 10})['data']
    for v in vs:
        print('version', v['attributes']['versionString'], v['attributes']['appStoreState'], v['id'])
    editable = [v for v in vs if v['attributes']['appStoreState'] in (
        'PREPARE_FOR_SUBMISSION', 'REJECTED', 'DEVELOPER_REJECTED', 'METADATA_REJECTED', 'INVALID_BINARY')]
    if not editable:
        sys.exit('no editable version')
    return editable[0]


def newest_build(app):
    bs = call('GET', '/builds', params={'filter[app]': app, 'sort': '-uploadedDate', 'limit': 10})['data']
    for b in bs:
        a = b['attributes']
        print('build', a['version'], a['processingState'], a['uploadedDate'], 'expired' if a.get('expired') else '')
    valid = [b for b in bs if b['attributes']['processingState'] == 'VALID' and not b['attributes'].get('expired')]
    if not valid:
        sys.exit('no valid build')
    want = os.environ.get('WANT_BUILD')
    if want:
        valid = [b for b in valid if b['attributes']['version'] == want]
        if not valid:
            sys.exit(f'build {want} is not valid yet')
    return valid[0]


def inspect():
    app = app_id()
    print('app', app)
    newest_build(app)
    for n in ('131', '132'):
        found = call('GET', '/builds', params={'filter[app]': app, 'filter[version]': n})['data']
        print('lookup build', n, [(b['attributes']['processingState'], b['attributes']['uploadedDate']) for b in found])
    infos = call('GET', f'/apps/{app}/appInfos')['data']
    for info in infos:
        for l in call('GET', f"/appInfos/{info['id']}/appInfoLocalizations")['data']:
            a = l['attributes']
            print('appinfo', info['attributes'].get('appStoreState') or info['attributes'].get('state'), a['locale'], '| name:', a.get('name'), '| subtitle:', a.get('subtitle'))
    v = editable_version(app)
    vid = v['id']
    b = call('GET', f'/appStoreVersions/{vid}/build')['data']
    print('attached build', b and b['attributes']['version'])
    for loc in call('GET', f'/appStoreVersions/{vid}/appStoreVersionLocalizations')['data']:
        a = loc['attributes']
        print('loc', a['locale'], '| desc:', (a.get('description') or '').replace('\n', ' / '))
        print('   keywords:', a.get('keywords'), '| promo:', a.get('promotionalText'), '| whatsNew:', a.get('whatsNew'))
        for s in call('GET', f"/appStoreVersionLocalizations/{loc['id']}/appScreenshotSets")['data']:
            shots = call('GET', f"/appScreenshotSets/{s['id']}/appScreenshots")['data']
            print('  set', s['attributes']['screenshotDisplayType'], len(shots),
                  [x['attributes'].get('imageAsset', {}) and (x['attributes']['imageAsset'].get('width'), x['attributes']['imageAsset'].get('height')) for x in shots][:2])
    rd = call('GET', f'/appStoreVersions/{vid}/appStoreReviewDetail', ok=(200, 404))
    if rd.get('data'):
        a = rd['data']['attributes']
        print('review: demo required', a.get('demoAccountRequired'), '| demo user set', bool(a.get('demoAccountName')),
              '| password set', bool(a.get('demoAccountPassword')), '| notes:', (a.get('notes') or '')[:300].replace('\n', ' '))
    subs = call('GET', '/reviewSubmissions', params={'filter[app]': app, 'filter[platform]': 'IOS', 'limit': 10})['data']
    for s in subs:
        print('submission', s['id'], s['attributes'].get('state'), s['attributes'].get('submittedDate'))


def apply():
    app = app_id()
    build = newest_build(app)
    v = editable_version(app)
    vid = v['id']
    call('PATCH', f'/appStoreVersions/{vid}/relationships/build', {'data': {'type': 'builds', 'id': build['id']}})
    print('attached build', build['attributes']['version'])
    notes, desc = notes_and_description()
    ar = json.load(open('docs/appstore_meta_ar.json', encoding='utf-8'))
    for loc in call('GET', f'/appStoreVersions/{vid}/appStoreVersionLocalizations')['data']:
        locale = loc['attributes']['locale']
        attrs = {'description': desc} if locale.startswith('en') else {
            'description': ar['description'], 'keywords': ar['keywords'], 'promotionalText': ar['promotionalText']}
        call('PATCH', f"/appStoreVersionLocalizations/{loc['id']}",
             {'data': {'type': 'appStoreVersionLocalizations', 'id': loc['id'], 'attributes': attrs}})
        print('texts updated', locale)
    for info in call('GET', f'/apps/{app}/appInfos')['data']:
        if (info['attributes'].get('appStoreState') or info['attributes'].get('state')) in ('READY_FOR_DISTRIBUTION', 'ACCEPTED'):
            continue
        for l in call('GET', f"/appInfos/{info['id']}/appInfoLocalizations")['data']:
            if l['attributes']['locale'].startswith('ar'):
                call('PATCH', f"/appInfoLocalizations/{l['id']}",
                     {'data': {'type': 'appInfoLocalizations', 'id': l['id'], 'attributes': {'subtitle': ar['subtitle']}}})
                print('subtitle updated', l['attributes']['locale'])
    rd = call('GET', f'/appStoreVersions/{vid}/appStoreReviewDetail', ok=(200, 404))
    if rd.get('data'):
        call('PATCH', f"/appStoreReviewDetails/{rd['data']['id']}",
             {'data': {'type': 'appStoreReviewDetails', 'id': rd['data']['id'], 'attributes': {'notes': notes}}})
        print('review notes updated')
    else:
        sys.exit('no review details yet: fill the demo account in App Store Connect first')


def upload_shot(set_id, path):
    data = open(path, 'rb').read()
    r = call('POST', '/appScreenshots', {'data': {'type': 'appScreenshots', 'attributes': {
        'fileName': os.path.basename(path), 'fileSize': len(data)},
        'relationships': {'appScreenshotSet': {'data': {'type': 'appScreenshotSets', 'id': set_id}}}}})['data']
    for op in r['attributes']['uploadOperations']:
        part = data[op['offset']:op['offset'] + op['length']]
        h = {x['name']: x['value'] for x in op.get('requestHeaders', [])}
        resp = requests.request(op['method'], op['url'], data=part, headers=h)
        if resp.status_code >= 300:
            sys.exit(f'upload failed {resp.status_code}')
    call('PATCH', f"/appScreenshots/{r['id']}", {'data': {'type': 'appScreenshots', 'id': r['id'], 'attributes': {
        'uploaded': True, 'sourceFileChecksum': hashlib.md5(data).hexdigest()}}})
    print('  uploaded', os.path.basename(path))


def shots():
    app = app_id()
    vid = editable_version(app)['id']
    for loc in call('GET', f'/appStoreVersions/{vid}/appStoreVersionLocalizations')['data']:
        for s in call('GET', f"/appStoreVersionLocalizations/{loc['id']}/appScreenshotSets")['data']:
            kind = s['attributes']['screenshotDisplayType']
            folder = os.path.join('store-shots', kind)
            if not os.path.isdir(folder):
                print('skip', loc['attributes']['locale'], kind, '(no new images)')
                continue
            for old in call('GET', f"/appScreenshotSets/{s['id']}/appScreenshots")['data']:
                call('DELETE', f"/appScreenshots/{old['id']}")
            print('replacing', loc['attributes']['locale'], kind)
            for name in sorted(os.listdir(folder)):
                if name.endswith('.png'):
                    upload_shot(s['id'], os.path.join(folder, name))


def submit():
    app = app_id()
    vid = editable_version(app)['id']
    subs = call('GET', '/reviewSubmissions', params={'filter[app]': app, 'filter[platform]': 'IOS', 'limit': 10})['data']
    open_sub = next((s for s in subs if s['attributes'].get('state') in ('READY_FOR_REVIEW', 'UNRESOLVED_ISSUES')), None)
    if open_sub is None:
        open_sub = call('POST', '/reviewSubmissions', {'data': {'type': 'reviewSubmissions', 'attributes': {'platform': 'IOS'},
                        'relationships': {'app': {'data': {'type': 'apps', 'id': app}}}}})['data']
    sid = open_sub['id']
    items = call('GET', f'/reviewSubmissions/{sid}/items', params={'include': 'appStoreVersion'})['data']
    has = False
    for it in items:
        ver = ((it.get('relationships') or {}).get('appStoreVersion') or {}).get('data') or {}
        print('item', it['id'], it['attributes'].get('state'), ver.get('id'))
        if ver.get('id') == vid:
            has = True
    if not has:
        call('POST', '/reviewSubmissionItems', {'data': {'type': 'reviewSubmissionItems', 'relationships': {
            'reviewSubmission': {'data': {'type': 'reviewSubmissions', 'id': sid}},
            'appStoreVersion': {'data': {'type': 'appStoreVersions', 'id': vid}}}}})
    r = call('PATCH', f'/reviewSubmissions/{sid}', {'data': {'type': 'reviewSubmissions', 'id': sid, 'attributes': {'submitted': True}}})
    print('submitted', sid, r['data']['attributes'].get('state'))


def diag():
    app = app_id()
    a = call('GET', f'/apps/{app}')['data']['attributes']
    print('app attrs', {k: a.get(k) for k in ('contentRightsDeclaration', 'primaryLocale', 'isOrEverWasMadeForKids')})
    v = editable_version(app)
    vid = v['id']
    print('version attrs', {k: v['attributes'].get(k) for k in ('copyright', 'releaseType', 'usesIdfa', 'downloadable', 'reviewType')})
    b = call('GET', f'/appStoreVersions/{vid}/build')['data']
    print('build attrs', {k: b['attributes'].get(k) for k in ('version', 'processingState', 'usesNonExemptEncryption', 'expired', 'buildAudienceType')})
    for loc in call('GET', f'/appStoreVersions/{vid}/appStoreVersionLocalizations')['data']:
        la = loc['attributes']
        print('loc', la['locale'], {k: (la.get(k) or '')[:60] for k in ('supportUrl', 'marketingUrl')})
        for st in call('GET', f"/appStoreVersionLocalizations/{loc['id']}/appScreenshotSets")['data']:
            for x in call('GET', f"/appScreenshotSets/{st['id']}/appScreenshots")['data']:
                print('  shot', st['attributes']['screenshotDisplayType'], x['attributes'].get('fileName'),
                      (x['attributes'].get('assetDeliveryState') or {}).get('state'), (x['attributes'].get('assetDeliveryState') or {}).get('errors'))
    for info in call('GET', f'/apps/{app}/appInfos')['data']:
        ia = info['attributes']
        print('appinfo', {k: ia.get(k) for k in ('appStoreState', 'state', 'appStoreAgeRating', 'kidsAgeBand')})
        pc = call('GET', f"/appInfos/{info['id']}/primaryCategory", ok=(200, 404))
        print('  primary category', (pc.get('data') or {}).get('id'))
        ar = call('GET', f"/appInfos/{info['id']}/ageRatingDeclaration", ok=(200, 404))
        if ar.get('data'):
            print('  age rating nulls', [k for k, val in ar['data']['attributes'].items() if val is None])
        for l in call('GET', f"/appInfos/{info['id']}/appInfoLocalizations")['data']:
            print('  privacy url', l['attributes'].get('privacyPolicyUrl'))


def fresh_submit():
    """Cancels the old rejected submission and submits the version in a new one."""
    app = app_id()
    vid = editable_version(app)['id']
    subs = call('GET', '/reviewSubmissions', params={'filter[app]': app, 'filter[platform]': 'IOS', 'limit': 10})['data']
    for s_ in subs:
        if s_['attributes'].get('state') in ('UNRESOLVED_ISSUES', 'WAITING_FOR_REVIEW'):
            call('PATCH', f"/reviewSubmissions/{s_['id']}", {'data': {'type': 'reviewSubmissions', 'id': s_['id'], 'attributes': {'canceled': True}}})
            print('canceled old submission', s_['id'])
    for _ in range(20):
        subs = call('GET', '/reviewSubmissions', params={'filter[app]': app, 'filter[platform]': 'IOS', 'limit': 10})['data']
        busy = [x for x in subs if x['attributes'].get('state') in ('CANCELING',)]
        if not busy:
            break
        time.sleep(10)
    for x in subs:
        print('submission', x['id'], x['attributes'].get('state'))
    sid = next((x['id'] for x in subs if x['attributes'].get('state') == 'READY_FOR_REVIEW'), None)
    if sid is None:
        sid = call('POST', '/reviewSubmissions', {'data': {'type': 'reviewSubmissions', 'attributes': {'platform': 'IOS'},
                   'relationships': {'app': {'data': {'type': 'apps', 'id': app}}}}})['data']['id']
        print('new submission', sid)
    items = call('GET', f'/reviewSubmissions/{sid}/items', params={'include': 'appStoreVersion'})['data']
    if not any((((it.get('relationships') or {}).get('appStoreVersion') or {}).get('data') or {}).get('id') == vid for it in items):
        call('POST', '/reviewSubmissionItems', {'data': {'type': 'reviewSubmissionItems', 'relationships': {
            'reviewSubmission': {'data': {'type': 'reviewSubmissions', 'id': sid}},
            'appStoreVersion': {'data': {'type': 'appStoreVersions', 'id': vid}}}}})
        print('item added')
    r = call('PATCH', f'/reviewSubmissions/{sid}', {'data': {'type': 'reviewSubmissions', 'id': sid, 'attributes': {'submitted': True}}})
    print('submitted', sid, r['data']['attributes'].get('state'))


def cancel():
    """Takes the version out of the review queue so a newer build can replace it."""
    app = app_id()
    for s_ in call('GET', '/reviewSubmissions', params={'filter[app]': app, 'filter[platform]': 'IOS', 'limit': 10})['data']:
        if s_['attributes'].get('state') in ('WAITING_FOR_REVIEW', 'UNRESOLVED_ISSUES'):
            call('PATCH', f"/reviewSubmissions/{s_['id']}", {'data': {'type': 'reviewSubmissions', 'id': s_['id'], 'attributes': {'canceled': True}}})
            print('canceled', s_['id'])
    time.sleep(20)
    editable_version(app)


{'cancel': cancel, 'fresh': fresh_submit, 'diag': diag, 'inspect': inspect, 'apply': apply, 'shots': shots, 'submit': submit}[sys.argv[1]]()
