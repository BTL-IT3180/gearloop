#!/usr/bin/env python3
"""Generate anonymous, reproducible GearLoop contribution tables."""
import argparse, collections as c, datetime as dt, json, pathlib, re, subprocess

p=argparse.ArgumentParser(description=__doc__)
p.add_argument('repo', type=pathlib.Path)
p.add_argument('snapshot', type=pathlib.Path)
p.add_argument('--mailmap', type=pathlib.Path, help='Private, approved mappings only')
a=p.parse_args()
s=json.loads(a.snapshot.read_text())
site='https://github.com/BTL-IT3180/gearloop'
def git(*args, stdin=None, check=True):
    return subprocess.run(['git','-C',str(a.repo),*args],input=stdin,
                          stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=check).stdout
def tips(shas):
    return ('\n'.join(sorted(set(shas)))+'\n').encode()
def history(shas, merge=False):
    opts=() if merge else ('--no-merges',)
    return set(git('rev-list',*opts,'--stdin',stdin=tips(shas)).decode().split())
def patch(left,right):
    diff=git('diff','--no-renames','--binary',left,right,'--')
    data=git('patch-id','--stable',stdin=diff).split()
    return data[0] if data else None
def parents(sha):
    return git('rev-list','--parents','-n','1',sha).decode().split()[1:]
def changes(sha):
    data=iter(git('diff-tree','--root','--no-commit-id','-r','-M','--numstat','-z',sha).decode(errors='replace').split('\0'))
    for row in data:
        if not row: continue
        add,sub,path=row.split('\t',2)
        rename=not path
        if rename:
            next(data)
            path=next(data)
        yield path,int(add) if add!='-' else 0,int(sub) if sub!='-' else 0,add=='-',rename
def category(p):
    p=p.lower()
    if p.endswith(('.drawio','.puml','.mmd','.pen','.svg')) or p.startswith(('docs/design/','docs/architecture/diagrams/')): return 'Thiết kế'
    if p.rsplit('/',1)[-1] in ('package-lock.json','yarn.lock','pnpm-lock.yaml','bun.lock','bun.lockb'): return 'Lockfile'
    if p.startswith(('.next/','dist/','node_modules/','coverage/','playwright-report/','test-results/')) or '/generated/' in p: return 'Sinh tự động'
    if p.startswith(('templates/','examples/','vendor/','third_party/')) or re.search(r'\.(example|sample|template)(\.|$)',p): return 'Mẫu / bên thứ ba'
    if p.startswith(('e2e/','tests/','test/')) or re.search(r'\.(spec|test)\.',p): return 'Kiểm thử'
    if p.startswith('docs/') or p.endswith(('.md','.rst','.pdf','.docx','.pptx')): return 'Tài liệu'
    if p.startswith(('src/server/','src/db/','src/lib/','src/app/api/','prisma/')) or p in ('src/auth.ts','src/middleware.ts'): return 'Backend'
    if p.startswith(('src/app/','src/components/','src/features/','public/')): return 'Frontend'
    return 'Cấu hình / công cụ'
def bot(k):
    n,e=[x.casefold() for x in k]
    if 'dependabot' in n or 'dependabot[bot]' in e: return 'Dependabot'
    if n in ('codex','chatgpt codex','openai codex','codex agent') or re.search(r'(?:^|\+)codex(?:\[bot\])?@',e): return 'Codex'
    if n.endswith('[bot]') or '[bot]@' in e or n in ('github','github-actions'): return 'Bot khác'
    return 'unknown'
def msg(s):
    w=re.findall(r'[^\W_]+', re.sub(r'^[^:]+:\s*','',s,count=1))
    if len(w)>=5 and re.match(r'^[a-z]+(\([^)]+\))?!?:\s+',s,re.I): return 'rõ'
    return 'nhận ra' if len(w)>=3 else 'mơ hồ'
def print_table(headers,rows):
    print('| '+' | '.join(headers)+' |')
    print('| '+' | '.join(['---']*len(headers))+' |')
    for row in rows:
        print('| '+' | '.join(str(x).replace('|','\\|').replace('\n',' ') for x in row)+' |')

main=s['main']
assert re.fullmatch('[0-9a-f]{40}',main)
refs=[r['sha'] for r in s['refs']]
assert all(re.fullmatch('[0-9a-f]{40}',sha) for sha in refs)
raw=history(refs)
inside=history([main])
all_main=history([main],True)
outside=raw-inside
assert len(inside)+len(outside)==len(raw)
squash, repeated, uncertain, not_main = {}, {}, [], []
for pr in s['prs']:
    num,head,merge=pr['n'],pr['head'],pr['merge']
    if pr['outcome']!='merged': continue
    if merge not in all_main:
        not_main.append(num); continue
    if head not in refs or head in all_main: continue
    ps=parents(merge)
    if len(ps)!=1: continue
    base=git('merge-base',head,ps[0],check=False).decode().strip()
    if not base:
        uncertain.append(num); continue
    group=(history([head])-history([base]))&outside
    if not group: continue
    fingerprint=patch(base,head)
    if fingerprint and fingerprint==patch(ps[0],merge):
        for sha in group: squash.setdefault(sha,num)
    else: uncertain.append(num)
main_patches={}
for sha in sorted(inside):
    ps=parents(sha)
    if len(ps)==1 and (fp:=patch(ps[0],sha)): main_patches.setdefault(fp,sha)
for sha in sorted(outside-squash.keys()):
    ps=parents(sha)
    if len(ps)==1 and (fp:=patch(ps[0],sha)) in main_patches: repeated[sha]=main_patches[fp]
clean=outside-squash.keys()-repeated.keys()
assert len(clean)+len(squash)+len(repeated)==len(outside)

format='%H%x00%aI%x00%an%x00%ae%x00%s'
rows=git('log','--no-merges','-z','--format='+format,'--stdin',stdin=tips(refs)).decode(errors='replace').split('\0')
assert rows.pop()=='' and len(rows)==5*len(raw)
records={sha:(dt.date.fromisoformat(d[:10]),(n,e),sub) for sha,d,n,e,sub in zip(*(rows[i::5] for i in range(5)))}
assert set(records)==raw
ids=sorted({x[1] for x in records.values()})
codes={k:f'G{i:02}' for i,k in enumerate(ids,1)}
mapped=c.defaultdict(list)
if a.mailmap:
    source=''.join(f'{n} <{e}>\n' for n,e in ids).encode()
    canonical=git('-c','mailmap.file='+str(a.mailmap.resolve()),'check-mailmap','--stdin',stdin=source).decode().splitlines()
    assert len(canonical)==len(ids)
    for k,v in zip(ids,canonical): mapped[v].append(k)
else:
    for k in ids: mapped[k].append(k)
adjusted={k: ('C'+codes[g[0]][1:] if len(g)>1 else codes[k]) for g in mapped.values() for k in g}
datasets=[('Gốc · main',inside,False),('Gốc · ngoài main',outside,False),
          ('Đối chiếu · main',inside,True),('Đối chiếu · ngoài main',clean,True)]
data={sha:list(changes(sha)) for sha in raw}
extra={'Thiết kế','Lockfile','Sinh tự động','Mẫu / bên thứ ba'}
print('# GearLoop #272 · Đối chiếu đóng góp Git v1\n')
print(f"Mốc chụp: **{s['captured']}**. Main: [{main[:7]}]({site}/commit/{main}). Tag v1.0.0 và nhánh release/v1.0.0: {s['v1'][:7]}.")
print(f"Phạm vi: {len(refs)} refs được liệt kê trong snapshot-272.json; {len(s['prs'])} PR công khai; nguồn yêu cầu [#272]({site}/issues/272).\n")
print_table(['Chỉ số','Số commit'],[
    ('Gốc, toàn bộ refs, duy nhất theo SHA',len(raw)),('Có trên main',len(inside)),('Chỉ ngoài main (gốc)',len(outside)),
    ('Ngoài main: diff tổng PR trùng squash',len(squash)),('Ngoài main: patch đơn trùng main',len(repeated)),
    ('Ngoài main còn sau loại trùng xác minh được',len(clean))])
print('\nKhông cộng gộp hai bảng gốc và đối chiếu. Số liệu không phải điểm đóng góp cá nhân.')
print('Danh tính Git không xuất ra báo cáo. Bản này '+('dùng ánh xạ riêng đã được người chạy cung cấp.' if a.mailmap else 'chưa gộp danh tính: không có .mailmap đã được các thành viên xác nhận.'))
print('AI hỗ trợ soạn trình phân tích và báo cáo #272. Chưa có căn cứ phân loại mức AI hỗ trợ theo từng commit khác; bot nhận diện rõ được tách riêng.')
print('Diff PR được coi là trùng khi patch-id ổn định so khớp với diff của commit gộp trên SHA main, hoặc patch đơn trùng một commit trên main. Không khớp thì giữ lại, không suy đoán.')
print('GitHub ghi đã gộp nhưng chưa thấy commit gộp trên SHA main: '+(', '.join(f'#{i}' for i in sorted(not_main)) or 'không')+'.')
print('Diff tổng chưa xác minh khớp: '+(', '.join(f'#{i}' for i in sorted(uncertain)) or 'không')+'.')
print('Số dòng chính loại nhị phân và bốn nhóm tệp đặc biệt bên dưới; một commit sửa nhiều nhóm có thể xuất hiện ở nhiều dòng theo tuần.')
print('Ngày/tuần ISO là theo ngày tác giả. Đổi tên dùng Git -M. Phân lớp thông điệp: rõ nếu có tiền tố kiểu Conventional Commits và mô tả ≥5 từ, còn lại ≥3 từ là nhận ra, dưới ngưỡng là mơ hồ. Đây là quy tắc sàng lọc.\n')
totals=[]; weekly=[]; special=[]
for scope,pool,norm in datasets:
    groups=c.defaultdict(list)
    weeks=c.defaultdict(list)
    exclusions=c.defaultdict(list)
    for sha in sorted(pool):
        d,k,subject=records[sha]
        code=adjusted[k] if norm else codes[k]
        groups[(code,bot(k))].append(sha)
        y,w,_=d.isocalendar()
        for path,add,sub,binary,rename in data[sha]:
            kind=category(path)
            cell=(sha,path,add,sub,binary)
            if kind in extra: exclusions[kind].append(cell)
            else: weeks[(code,f'{y}-W{w:02}',kind)].append(cell)
    assert sum(map(len,groups.values()))==len(pool)
    for (code,status),shas in sorted(groups.items()):
        dates=[records[x][0] for x in shas]; first,last=min(dates),max(dates)
        items=[v for sha in shas for v in data[sha]]
        selected=[v for v in items if category(v[0]) not in extra and not v[3]]
        plus=sum(v[1] for v in selected); minus=sum(v[2] for v in selected)
        m=c.Counter(msg(records[x][2]) for x in shas)
        totals.append((scope,code,status,len(shas),plus,minus,plus-minus,len({v[0] for v in items}),
                       len({v[0] for v in items if v[3]}),first,last,(last-first).days,
                       len({d.isocalendar()[:2] for d in dates}),sum(v[4] for v in items),
                       m['rõ'],m['nhận ra'],m['mơ hồ']))
    for (code,w,kind),items in sorted(weeks.items()):
        weekly.append((scope,code,w,kind,len({v[0] for v in items}),sum(v[2] for v in items),
                       sum(v[3] for v in items),len({v[1] for v in items})))
    for kind,items in sorted(exclusions.items()):
        special.append((scope,kind,len({v[1] for v in items}),len({v[1] for v in items if v[4]}),
                        sum(v[2] for v in items),sum(v[3] for v in items)))
print('## 1. Tổng theo bí danh Git\n')
print_table(['Phạm vi','Mã','Xác minh','Commit','+','−','Ròng','Tệp','Nhị phân','Đầu','Cuối','Khoảng ngày','Tuần','Đổi tên','Rõ','Nhận ra','Mơ hồ'],totals)
print('\n## 2. Theo tuần và nhóm công việc\n')
print_table(['Phạm vi','Mã','Tuần','Nhóm','Commit','+','−','Tệp'],weekly)
print('\n## 3. Tệp thống kê riêng\n')
print_table(['Phạm vi','Nhóm','Tệp','Nhị phân','+','−'],special)
group_pr=c.defaultdict(list); given=c.defaultdict(c.Counter)
states=('APPROVED','CHANGES_REQUESTED','COMMENTED','DISMISSED','PENDING')
for x in s['prs']:
    group_pr[x['author']].append(x)
    for who,state in x['reviews']: given[who][state]+=1
print('\n## 4. PR & rà soát (mã Pxx, không tự ánh xạ với mã Gxx)\n')
coverage=sum(x['covered'] for x in s['prs'])
print(f'Đọc được review của {coverage}/{len(s["prs"])} PR. PR không đọc được review là unknown, không kết luận không có review. Ý kiến review là sự kiện, không phải số người.')
prows=[]
for code,grp in sorted(group_pr.items()):
    oc=c.Counter(x['outcome'] for x in grp)
    rc=c.Counter(state for x in grp for _,state in x['reviews'])
    prows.append([code,len(grp),oc['merged'],oc['closed'],oc['open'],sum(x['covered'] for x in grp),
                  *(rc[z] for z in states),sum(x['issue_comments'] or 0 for x in grp),
                  ', '.join(f'[#'+str(x['n'])+f']({site}/pull/'+str(x['n'])+')' for x in grp)])
print_table(['Mã','PR','Gộp','Đóng không gộp','Mở','Có dữ liệu review','Duyệt nhận','YC sửa nhận','Nhận xét nhận','Review hủy','Review chờ','Bình luận PR','Nguồn'],prows)
print('\nReview đã thực hiện (trong tập truy xuất được):\n')
print_table(['Mã','Duyệt','Yêu cầu sửa','Nhận xét','Hủy','Chờ'],
            [(k,*(v[z] for z in states)) for k,v in sorted(given.items())])
print(f'\nVí dụ kiểm chứng: [PR #249]({site}/pull/249), [CI trên b328f68]({site}/actions/runs/49340117992).')
print('\n## 5. Dấu vết đối chiếu và biến động\n')
largest=sorted(((add+sub,sha,path,add,sub,rename) for sha in inside|clean
                for path,add,sub,binary,rename in data[sha] if not binary and add+sub),key=lambda x:(-x[0],x[1],x[2]))
print_table(['Commit','Đường dẫn','Nhóm','+','−','Đổi tên'],[(f'[{sha[:7]}]({site}/commit/{sha})',path,category(path),x,y,'Có' if moved else 'Không') for _,sha,path,x,y,moved in largest[:8]])
print('\nThiết kế và lockfile được tách khỏi số dòng mã; xóa nhiều hoặc đổi tên là tín hiệu để xem diff, không phải điểm trừ.')
b=chr(96)*3
print('\n<details><summary>Bằng chứng loại trùng: SHA nguồn và nơi đã tính</summary>\n')
print_table(['SHA nguồn ngoài main','Đã tính qua'],[
    *[(f'[{sha[:7]}]({site}/commit/{sha})',f'[squash PR #{num}]({site}/pull/{num})') for sha,num in sorted(squash.items())],
    *[(f'[{sha[:7]}]({site}/commit/{sha})',f'[{dst[:7]}]({site}/commit/{dst})') for sha,dst in sorted(repeated.items())]])
print('\n</details>')
print('\n## 6. Tái lập và trạng thái nghiệm thu\n')
print(b+'sh')
print("git ls-remote origin 'refs/heads/*' 'refs/tags/*' 'refs/pull/*/head'")
print("git fetch origin '+refs/heads/*:refs/snapshot/heads/*' '+refs/tags/*:refs/snapshot/tags/*' '+refs/pull/*/head:refs/snapshot/pull/*/head'")
print("python3 git_contributions.py /duong-dan/gearloop snapshot-272.json > bao-cao-272.md")
print(b)
print('\nNếu cần kiểm tra Git gốc, chỉ lưu kết quả lệnh dưới đây ở nơi riêng tư (không đưa lên GitHub):\n')
print(b+'sh')
print("umask 077\ngit log --all --no-merges --use-mailmap --numstat --format='%aI%x09%H%x09%an%x09%ae%x09%aN%x09%aE%x09%s' > /tmp/272-raw-private.tsv")
print(b)
print('\nNhánh đã xóa không còn PR ref, hoặc object không truy cập được, không nằm trong tập. Số liệu chỉ cố định với snapshot này. Chờ chủ tài khoản xác nhận ánh xạ riêng và người kiểm tra độc lập đối chiếu; chưa đóng #272.')
