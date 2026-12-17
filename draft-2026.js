const selected = new Set();
const roster = document.getElementById('roster');
const cardTemplate = document.getElementById('foal-card');
const compareButton = document.getElementById('open-compare');
const pedigreeDialog = document.getElementById('pedigree-dialog');
const compareDialog = document.getElementById('compare-dialog');

function parentName(id) {
    return ancestors2026[id]?.name || 'Unknown';
}

function scrollableTable(table, label) {
    const wrapper = document.createElement('div');
    wrapper.className = 'chart-scroll';
    wrapper.tabIndex = 0;
    wrapper.setAttribute('role', 'region');
    wrapper.setAttribute('aria-label', label);
    wrapper.append(table);
    return wrapper;
}

function tableWithHead(className, headings) {
    const table = document.createElement('table');
    table.className = className;
    const row = table.createTHead().insertRow();
    for (const heading of headings) {
        const cell = document.createElement('th');
        cell.scope = 'col';
        cell.textContent = heading;
        row.append(cell);
    }
    table.createTBody();
    return table;
}

function showPedigree(foal) {
    document.getElementById('pedigree-title').textContent = foal.brand + ' pedigree';
    document.getElementById('pedigree-summary').textContent =
        foal.sex + ' · ' + parentName(foal.sireId) + ' × ' + parentName(foal.damId);

    const headings = ['Parents', 'Grandparents', 'Great-grandparents', 'Great-great-grandparents'];
    const table = tableWithHead('pedigree', headings);
    const body = table.tBodies[0];
    const rows = Array.from({ length: 2 ** headings.length }, () => body.insertRow());

    function addAncestor(id, generation, row, span, branch) {
        const record = ancestors2026[id];
        const cell = rows[row].insertCell();
        cell.rowSpan = span;
        cell.className = branch;
        if (generation === 1) {
            const role = document.createElement('span');
            role.className = 'parent-role';
            role.textContent = branch === 'sire-branch' ? 'Sire' : 'Dam';
            cell.append(role);
        }
        if (record) {
            cell.append(record.name);
            if (record.birthYear && !record.name.includes(record.birthYear)) {
                const year = document.createElement('small');
                year.textContent = record.birthYear;
                cell.append(year);
            }
        } else {
            cell.classList.add('unknown');
            cell.textContent = '—';
            cell.setAttribute('aria-label', 'Unknown ancestor');
        }
        if (span > 1) {
            addAncestor(record?.sireId, generation + 1, row, span / 2, branch);
            addAncestor(record?.damId, generation + 1, row + span / 2, span / 2, branch);
        }
    }

    addAncestor(foal.sireId, 1, 0, rows.length / 2, 'sire-branch');
    addAncestor(foal.damId, 1, rows.length / 2, rows.length / 2, 'dam-branch');
    document.getElementById('pedigree-content').replaceChildren(scrollableTable(table, 'Four-generation pedigree'));
    pedigreeDialog.showModal();
}

let activeVideo;

function videoPreview(videoId, title) {
    const play = document.createElement('button');
    play.type = 'button';
    play.className = 'video-preview';
    play.setAttribute('aria-label', 'Play ' + title);
    const thumbnail = document.createElement('img');
    thumbnail.alt = '';
    thumbnail.loading = 'lazy';
    thumbnail.src = 'https://i.ytimg.com/vi/' + videoId + '/hqdefault.jpg';
    thumbnail.onerror = () => thumbnail.hidden = true;
    play.append(thumbnail);
    play.onclick = () => {
        if (activeVideo) activeVideo.frame.replaceWith(activeVideo.play);
        const frame = document.createElement('iframe');
        frame.title = title;
        frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
        frame.allowFullscreen = true;
        frame.referrerPolicy = 'strict-origin-when-cross-origin';
        frame.src = 'https://www.youtube-nocookie.com/embed/' + videoId + '?autoplay=1&playsinline=1&rel=0';
        play.replaceWith(frame);
        activeVideo = { frame, play };
    };
    return play;
}

for (const foal of foals2026) {
    const card = cardTemplate.content.firstElementChild.cloneNode(true);
    card.classList.toggle('uno-mas', foal.sireId === 543);
    card.querySelector('[data-brand]').textContent = foal.brand;
    card.querySelector('[data-sex]').textContent = foal.sex;
    card.querySelector('[data-sire]').textContent = parentName(foal.sireId);
    card.querySelector('[data-dam]').textContent = parentName(foal.damId);
    card.querySelector('[data-note]').textContent = foal.familyNote;
    const bio = card.querySelector('[data-bio]');
    bio.textContent = foal.bio;
    bio.hidden = !foal.bio;

    const clip = mareVideos[foal.damId];
    if (clip) {
        const [videoId, title, caption] = clip;
        const video = document.createElement('div');
        video.className = 'family-video';
        const link = document.createElement('a');
        link.href = 'https://youtu.be/' + videoId;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = 'Open on YouTube ↗';
        video.append(videoPreview(videoId, title), title);
        if (caption) {
            const description = document.createElement('span');
            description.textContent = caption;
            video.append(description);
        }
        video.append(link);
        bio.after(video);
    }

    const pedigree = card.querySelector('[data-pedigree]');
    pedigree.setAttribute('aria-label', 'Pedigree for ' + foal.brand);
    pedigree.addEventListener('click', () => showPedigree(foal));

    const compare = card.querySelector('[data-select]');
    compare.setAttribute('aria-label', 'Compare ' + foal.brand);
    compare.addEventListener('click', () => {
        if (selected.has(foal.id)) {
            selected.delete(foal.id);
        } else {
            selected.add(foal.id);
        }
        compare.setAttribute('aria-pressed', String(selected.has(foal.id)));
        compareButton.disabled = selected.size < 2;
        compareButton.textContent = selected.size ? 'Compare picks (' + selected.size + ')' : 'Compare picks';
        document.getElementById('compare-status').textContent =
            selected.size === 1 ? 'Select another foal to compare.' : selected.size + ' foals selected.';
    });
    roster.append(card);
}

compareButton.addEventListener('click', () => {
    const picks = foals2026.filter(foal => selected.has(foal.id));
    const table = tableWithHead('compare', ['Foal', ...picks.map(foal => foal.brand)]);
    const fields = [
        ['Sex', foal => foal.sex],
        ['Sire', foal => parentName(foal.sireId)],
        ['Dam', foal => parentName(foal.damId)],
        ['Family connection', foal => foal.familyNote]
    ];
    if (picks.some(foal => foal.bio)) {
        fields.push(['Bio', foal => foal.bio || '—']);
    }
    for (const [label, value] of fields) {
        const row = table.tBodies[0].insertRow();
        const heading = document.createElement('th');
        heading.scope = 'row';
        heading.textContent = label;
        row.append(heading);
        for (const foal of picks) {
            row.insertCell().textContent = value(foal);
        }
    }
    document.getElementById('compare-content').replaceChildren(scrollableTable(table, 'Selected foals'));
    compareDialog.showModal();
});
