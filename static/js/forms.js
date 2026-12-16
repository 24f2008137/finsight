var modal = $('#txn-modal'),
  form = $('#txn-form'),
  chips = $('#chips');
function setKind(kind, chosen) {
  form.kind.value = kind;
  $$('#kind-seg button').forEach(function (b) {
    b.classList.toggle('on', b.dataset.kind === kind);
  });
  $('#method-wrap').hidden = kind === 'income';
  chips.innerHTML = '';
  boot.cats[kind].forEach(function (c, i) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.dataset.v = c[0];
    b.innerHTML = '<span>' + c[1] + '</span>' + esc(c[0]);
    b.addEventListener('click', function () {
      pick(c[0]);
    });
    chips.appendChild(b);
  });
  pick(chosen || boot.cats[kind][0][0]);
  if (!$('#txn-title').dataset.edit) {
    $('#save-btn').textContent = kind === 'expense' ? 'Save expense' : 'Save income';
  }
}
function pick(v) {
  form.category.value = v;
  $$('.chip', chips).forEach(function (c) {
    c.classList.toggle('on', c.dataset.v === v);
  });
}
function openTxn(kind, txn) {
  form.reset();
  var editing = !!txn;
  $('#txn-title').dataset.edit = editing ? '1' : '';
  $('#txn-title').textContent = editing ? 'Edit transaction' : 'Add transaction';
  form.action = editing ? '/transaction/' + txn.id + '/edit' : '/transaction/add';
  $('#f-date').value = editing ? txn.date : boot.today;
  setKind(editing ? txn.kind : kind, editing ? txn.category : null);
  if (editing) {
    $('#amt').value = txn.amount;
    $('#f-title').value = txn.title === txn.category ? '' : txn.title;
    $('#f-note').value = txn.note || '';
    if (txn.payment_method) $('#f-method').value = txn.payment_method;
    $('#save-btn').textContent = 'Save changes';
  }
  modal.hidden = false;
  document.body.classList.add('lock');
  setTimeout(function () {
    $('#amt').focus();
  }, 40);
}
function closeModals() {
  $$('.modal').forEach(function (m) {
    m.hidden = true;
  });
  document.body.classList.remove('lock');
}
$$('[data-add]').forEach(function (b) {
  b.addEventListener('click', function () {
    openTxn(b.dataset.add);
  });
});
$$('[data-edit]').forEach(function (b) {
  b.addEventListener('click', function () {
    openTxn(null, JSON.parse(b.dataset.edit));
  });
});
$$('#kind-seg button').forEach(function (b) {
  b.addEventListener('click', function () {
    setKind(b.dataset.kind);
  });
});
$$('[data-close]').forEach(function (b) {
  b.addEventListener('click', closeModals);
});
$$('.modal').forEach(function (m) {
  m.addEventListener('mousedown', function (e) {
    if (e.target === m) closeModals();
  });
});
$('#goal-open').addEventListener('click', function () {
  $('#goal-modal').hidden = false;
  document.body.classList.add('lock');
  setTimeout(function () {
    $('#g-name').focus();
  }, 40);
});
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape') return closeModals();
  var tag = (e.target.tagName || '').toLowerCase();
  if (
    (e.key === 'n' || e.key === 'N') &&
    !e.metaKey &&
    !e.ctrlKey &&
    !e.altKey &&
    !/input|select|textarea/.test(tag) &&
    $$('.modal').every(function (m) {
      return m.hidden;
    })
  ) {
    e.preventDefault();
    openTxn('expense');
  }
});
$$('form[data-confirm]').forEach(function (f) {
  f.addEventListener('submit', function (e) {
    if (!confirm(f.dataset.confirm)) e.preventDefault();
  });
});

$('#budget-toggle').addEventListener('click', function () {
  var f = $('#budget-form');
  f.hidden = !f.hidden;
  if (!f.hidden) f.querySelector('input').focus();
});
function setGoal(c, open) {
  c.closest('.goal').querySelector('.goal-more').hidden = !open;
  c.setAttribute('aria-expanded', open);
  c.classList.toggle('open', open);
}
$$('.chev').forEach(function (c) {
  c.addEventListener('click', function () {
    var open = c.closest('.goal').querySelector('.goal-more').hidden;
    $$('.chev').forEach(function (o) {
      setGoal(o, false);
    });
    setGoal(c, open);
  });
});
