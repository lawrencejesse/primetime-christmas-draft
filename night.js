if (location.protocol !== 'file:') {
    startNight();
}

function startNight() {
    const board = document.querySelector('#board');
    const notice = document.querySelector('#notice');
    const hostButton = document.querySelector('#host');
    const brands = foals2026.map(foal => foal.brand);
    const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    let state;
    let busy = false;
    let offline = false;
    document.querySelector('#night').hidden = false;

    async function sync(action, fields = {}) {
        if (busy && !action) return;
        if (action) busy = true;
        const headers = {
            'X-Host': sessionStorage.host2026 || '',
            'X-Player': localStorage.player2026 || ''
        };
        try {
            const options = { headers };
            if (action) {
                headers['Content-Type'] = 'application/json';
                options.method = 'POST';
                options.body = JSON.stringify({ action, version: state.version, ...fields });
            }
            const response = await fetch('/api/night/2026', options);
            const next = await response.json();
            if (!response.ok) {
                if (response.status === 403) sessionStorage.removeItem('host2026');
                notice.textContent = next.error;
                return;
            }
            if (next.key) localStorage.player2026 = next.key;
            if (offline || action) notice.textContent = '';
            offline = false;
            if (state && next.version < state.version) return;
            if (state && next.version === state.version && next.host === state.host && next.player === state.player) return;
            state = next;
            render();
        } catch {
            offline = true;
            notice.textContent = 'Connection interrupted. Check the board before retrying.';
        } finally {
            if (action) busy = false;
        }
    }

    hostButton.onclick = () => {
        if (!state) return;
        if (state.host) sessionStorage.removeItem('host2026');
        else if (!state.protected) sessionStorage.host2026 = 'commissioner';
        else {
            const code = prompt('Commissioner code');
            if (!code) return;
            sessionStorage.host2026 = code.trim();
        }
        notice.textContent = '';
        sync();
    };

    function button(action, label) {
        return '<button type="button" class="button primary" data-action="' + action + '">' + label + '</button>';
    }

    function table(headings, rows) {
        return '<div class="chart-scroll"><table><thead><tr>' +
            headings.map(label => '<th>' + label + '</th>').join('') +
            '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>';
    }

    function render() {
        const {host, player, players, order, picks, sales, places, scores, fee, paid, sent} = state;
        const final = places.length > 0;
        const turn = order[picks.length];
        const owner = horse => sales[horse]?.[0] || order[picks.indexOf(horse)];
        const available = brands.filter(h => !picks.includes(h));
        const pot = players.length * fee + Object.values(sales).reduce((sum, sale) => sum + sale[1], 0);
        const first = Math.round(pot * .6);
        const second = Math.round(pot * .3);
        const prizes = [first, second, pot - first - second];
        hostButton.textContent = host ? 'Leave commissioner view' : 'Commissioner';
        let html = player ? '<p>Playing as <strong>' + escape(player) + '</strong></p>' : '';
        if (!order.length) {
            html += '<h3>Entries · ' + players.length + ' of 9</h3>';
            html += players.map((name,i) => '<div class="controls">' + escape(name) +
                (host ? button('remove','Remove').replace('data-action','data-index="'+i+'" data-action') : '') + '</div>').join('');
            if ((!player || host) && players.length < 9) {
                html += '<form id="join"><input required maxlength="28" placeholder="First name" aria-label="Player name"><button class="button primary">' +
                    (host ? 'Add player' : 'Join draft') + '</button></form>';
            }
            if (host) html += '<div class="controls"><label>Entry $ <input id="fee" type="number" min="0" value="'+fee+'"></label>' + button('draw','Close entries & draw order') + '</div>';
            else html += '<p>The commissioner sets the entry fee when entries close.</p>';
        } else {
            html += '<h3>' + (turn ? 'On the clock · ' + escape(turn) : 'Draft order') + '</h3>';
            html += table(['Pick','Player','Horse'], order.map((name,i) =>
                '<tr class="'+(name === turn ? 'turn' : '')+'"><td>'+(i+1)+'</td><td>'+escape(name)+'</td><td>'+(picks[i] || '—')+'</td></tr>'));
            if (turn && (host || player === turn)) {
                html += '<div class="controls">' + available.map(h => button('pick','Pick '+h)).join('') + '</div>';
            }
            if (host && picks.length && !final && !Object.keys(sales).length) html += button('undo','Undo last pick');
            if (!turn && available.length) {
                html += '<h3>Auction · $2 increments</h3>';
                for (const horse of available) {
                    const [buyer, bid] = sales[horse] || ['', ''];
                    if (host && !final) {
                        html += '<form data-horse="'+horse+'"><strong>'+horse+'</strong><select aria-label="Buyer for '+horse+'"><option value="">Unsold</option>' +
                            players.map((name,i) => '<option value="'+i+'" '+(buyer === name ? 'selected' : '')+'>'+escape(name)+'</option>').join('') +
                            '</select> $<input aria-label="Bid for '+horse+'" type="number" step="2" min="2" value="'+bid+'"><button class="button primary">Save sale</button></form>';
                    } else html += '<p>'+horse+' · '+(buyer ? escape(buyer)+' · $'+bid : 'Unsold')+'</p>';
                }
            }
            if (!turn) {
                html += '<h3>'+(final ? 'Final standings' : 'Judging')+'</h3>';
                if (final) html += '<p class="winner">Champion · '+places[0]+' · '+escape(owner(places[0]))+'</p>';
                const editing = host && !final;
                if (editing) html += '<p>Scores are optional. Rank by score or enter places directly. Break ties before confirming.</p>';
                html += table(['Horse','Owner','Score / 25','Place','Prize'], (final ? places : brands).map((h,i) => {
                    const score = scores[h] ?? '';
                    return '<tr><td>'+h+'</td><td>'+escape(owner(h) || 'Unsold')+'</td><td>' +
                        (editing ? '<input type="number" min="1" max="25" step="any" aria-label="Score '+h+'" id="score'+h+'" value="'+score+'">' : score) +
                        '</td><td>'+(editing ? '<input type="number" min="1" max="9" aria-label="Place '+h+'" id="place'+h+'">' : final ? i+1 : '—') +
                        '</td><td>'+(final && i<3 ? '$'+prizes[i] : '—')+'</td></tr>';
                }));
                if (editing) html += '<div class="controls">'+button('scores','Save scores')+button('rank','Rank by score')+button('final','Confirm placings & payouts')+'</div>';
                if (host && final) html += button('reopen','Correct results');
            }
            const collected = Object.values(paid).reduce((sum,n)=>sum+n,0);
            html += '<h3>Pot $'+pot+' · Collected $'+collected+'</h3><p>Entry $'+fee+' · 60 / 30 / 10 split · $'+prizes.join(' / $')+'</p>';
            html += table(['Player','Owes','Collected','Won','Paid out','Net due to player'],players.map((name,i)=>{
                const due = fee + Object.values(sales).reduce((sum,[buyer,bid])=>sum+(buyer===name ? bid : 0),0);
                const won = prizes.reduce((sum,prize,j)=>sum+(owner(places[j])===name ? prize : 0),0);
                const received = paid[name] || 0;
                const delivered = sent[name] || 0;
                return '<tr data-index="'+i+'"><td>'+escape(name)+'</td><td>$'+due+'</td><td>'+(host ? button('paid','$'+received) : '$'+received)+'</td><td>$'+won+'</td><td>'+(host && final ? button('sent','$'+delivered) : '$'+delivered)+'</td><td>$'+(won-delivered-due+received)+'</td></tr>';
            }));
            if (host) html += '<p>Tap a collected or paid-out amount to update it.</p>';
        }
        const inputs = [...board.querySelectorAll('#fee, input[id^="score"], input[id^="place"]')];
        const values = inputs.map(input => [input.id, input.value]);
        board.innerHTML = html;
        for (const [id, value] of values) {
            const field = document.getElementById(id);
            if (field) field.value = value;
        }
    }

    board.onsubmit = event => {
        event.preventDefault();
        const form = event.target;
        if (form.id === 'join') return sync('join',{name:form.querySelector('input').value});
        const name = state.players[form.querySelector('select').value] || '';
        sync('sale',{horse:form.dataset.horse,name,amount:Number(form.querySelector('input').value)});
    };

    board.onclick = event => {
        const target = event.target;
        const action = target.dataset.action;
        if (!action || busy) return;
        const name = state.players[target.closest('[data-index]')?.dataset.index];
        if (action === 'pick') {
            const horse = target.textContent.split(' ')[1];
            if (confirm('Draft '+horse+' for '+state.order[state.picks.length]+'?')) sync(action,{horse});
        } else if (action === 'draw') {
            const amount = Number(document.querySelector('#fee').value);
            if (confirm('Close registration at $'+amount+' each and draw once?')) sync(action,{amount});
        } else if (action === 'paid' || action === 'sent') {
            const amount = prompt('Total dollars '+(action==='paid' ? 'collected from ' : 'paid out to ')+name,state[action][name] || 0);
            if (amount !== null) sync(action,{name,amount:Number(amount)});
        } else if (['scores','rank','final'].includes(action)) {
            const scores = {};
            const place = h => document.getElementById('place'+h);
            for (const h of brands) {
                const input = document.getElementById('score'+h);
                if (!input.reportValidity()) return;
                if (input.value) scores[h] = Number(input.value);
            }
            if (action === 'rank') {
                if (Object.keys(scores).length !== brands.length) return alert('Score all nine horses first.');
                for (const h of brands) {
                    const values = Object.values(scores);
                    place(h).value = values.filter(v=>v===scores[h]).length > 1 ? '' : 1+values.filter(v=>v>scores[h]).length;
                }
                notice.textContent = 'Review the order and fill any tied places manually.';
                return;
            }
            const final = action === 'final';
            const places = [];
            if (final) {
                for (const h of brands) {
                    const rank = Number(place(h).value);
                    if (!Number.isInteger(rank) || rank<1 || rank>9 || places[rank-1]) return alert('Use each place from 1 to 9 once.');
                    places[rank-1] = h;
                }
                if (!confirm('Confirm first through third: '+places.slice(0,3).join(', ')+'?')) return;
            }
            sync('results',{scores,places,final});
        } else if (confirm(target.textContent+'?')) sync(action,{name});
    };
    sync();
    setInterval(()=>sync(),2500);
}
