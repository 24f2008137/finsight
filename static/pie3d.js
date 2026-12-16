(function (root) {
  'use strict';

  var TAU = Math.PI * 2,
    START = -Math.PI / 2;

  function rgb(c) {
    var n = parseInt(c.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function mix(c, target, f) {
    var a = rgb(c);
    return (
      'rgb(' +
      a
        .map(function (v, i) {
          return Math.round(v + (target[i] - v) * f);
        })
        .join(',') +
      ')'
    );
  }
  function light(c, f) {
    return mix(c, [255, 255, 255], f);
  }
  function dark(c, f) {
    return mix(c, [0, 0, 0], f);
  }
  function isLight(c) {
    var a = rgb(c);
    return (a[0] * 299 + a[1] * 587 + a[2] * 114) / 1000 > 150;
  }
  function ease(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function Pie3D(canvas, items, opts) {
    opts = opts || {};
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.items = items;
    this.total = items.reduce(function (s, i) {
      return s + i.value;
    }, 0);
    this.onHover = opts.onHover || function () {};
    this.reduce = !!opts.reduceMotion;
    this.hover = -1;
    this.pop = items.map(function () {
      return 0;
    });
    this.sweep = this.reduce ? 1 : 0;
    this.tilt = this.reduce ? 0.56 : 0.95;
    this.tiltTarget = 0.56;
    this.running = false;
    this.W = 0;
    this.H = 0;
    this.dpr = 1;
    this.geo = null;

    var acc = 0,
      self = this;
    this.span = items.map(function (it) {
      var f0 = acc;
      acc += it.value / (self.total || 1);
      return [f0, acc];
    });
    this._bind();
    this.resize();
  }

  Pie3D.prototype._bind = function () {
    var self = this,
      cv = this.cv;
    cv.addEventListener('pointermove', function (e) {
      var r = cv.getBoundingClientRect(),
        x = e.clientX - r.left,
        y = e.clientY - r.top;
      self.tiltTarget = 0.5 + 0.14 * Math.max(0, Math.min(1, y / (r.height || 1)));
      self.setHover(self.hit(x, y), x, y);
      self.start();
    });
    cv.addEventListener('pointerleave', function () {
      self.tiltTarget = 0.56;
      self.setHover(-1);
      self.start();
    });
    if (window.ResizeObserver)
      new ResizeObserver(function () {
        self.resize();
      }).observe(cv);
    else
      window.addEventListener('resize', function () {
        self.resize();
      });
  };

  Pie3D.prototype.setHover = function (i, x, y) {
    if (i !== this.hover) {
      this.hover = i;
      this.cv.style.cursor = i >= 0 ? 'pointer' : 'default';
      this.start();
    }
    this.onHover(i, x, y);
  };

  Pie3D.prototype.resize = function () {
    var r = this.cv.getBoundingClientRect();
    if (!r.width || !r.height) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.W = r.width;
    this.H = r.height;
    this.cv.width = Math.round(this.W * this.dpr);
    this.cv.height = Math.round(this.H * this.dpr);
    this.draw();
    this.start();
  };

  Pie3D.prototype.geometry = function (tilt) {
    var W = this.W,
      H = this.H,
      room = 22;
    var rx = Math.min(W / 2 - 38, (H - room - 14) / (2 * tilt + 0.14));
    var h = rx * 0.14,
      ry = rx * tilt;
    var top = (H - (2 * ry + h)) / 2;
    return { rx: rx, ry: ry, h: h, cx: W / 2, cy: top + ry };
  };

  Pie3D.prototype.angles = function (i) {
    var k = ease(this.sweep) * TAU;
    return [START + this.span[i][0] * k, START + this.span[i][1] * k];
  };

  Pie3D.prototype.hit = function (x, y) {
    var g = this.geo;
    if (!g || this.sweep < 1) return -1;
    var nx = (x - g.cx) / g.rx,
      ny = (y - g.cy) / g.ry,
      ny2 = (y - g.h - g.cy) / g.ry;
    var onTop = nx * nx + ny * ny <= 1.02;
    var onWall = !onTop && ny2 > 0 && nx * nx + ny2 * ny2 <= 1 && ny > 0;
    if (!onTop && !onWall) return -1;
    var a = Math.atan2(onTop ? ny : ny2, nx);
    if (a < START) a += TAU;
    var f = (a - START) / TAU;
    for (var i = 0; i < this.span.length; i++) if (f >= this.span[i][0] && f < this.span[i][1]) return i;
    return this.span.length - 1;
  };

  function topPath(ctx, g, a0, a1, ox, oy, full) {
    ctx.beginPath();
    if (!full) ctx.moveTo(g.cx + ox, g.cy + oy);
    ctx.ellipse(g.cx + ox, g.cy + oy, g.rx, g.ry, 0, a0, a1);
    if (!full) ctx.closePath();
  }

  Pie3D.prototype.offset = function (i) {
    var a = this.angles(i),
      mid = (a[0] + a[1]) / 2,
      p = ease(this.pop[i]);
    return { x: Math.cos(mid) * p * 14, y: Math.sin(mid) * p * 8 - p * 9 };
  };

  Pie3D.prototype.wall = function (i, g, o) {
    var ctx = this.ctx,
      a = this.angles(i),
      c = this.items[i].color;
    var s = Math.max(a[0], 0),
      e = Math.min(a[1], Math.PI);
    if (s >= e) return;
    var x = g.cx + o.x,
      y = g.cy + o.y;
    ctx.beginPath();
    ctx.moveTo(x + g.rx * Math.cos(s), y + g.ry * Math.sin(s));
    ctx.ellipse(x, y, g.rx, g.ry, 0, s, e);
    ctx.lineTo(x + g.rx * Math.cos(e), y + g.ry * Math.sin(e) + g.h);
    ctx.ellipse(x, y + g.h, g.rx, g.ry, 0, e, s, true);
    ctx.closePath();
    var grad = ctx.createLinearGradient(x - g.rx, 0, x + g.rx, 0);
    grad.addColorStop(0, dark(c, 0.42));
    grad.addColorStop(0.35, dark(c, 0.22));
    grad.addColorStop(0.7, dark(c, 0.36));
    grad.addColorStop(1, dark(c, 0.55));
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.55)';
    ctx.lineWidth = 1;
    ctx.stroke();
  };

  Pie3D.prototype.radial = function (i, g, o) {
    var ctx = this.ctx,
      a = this.angles(i),
      c = this.items[i].color,
      x = g.cx + o.x,
      y = g.cy + o.y;
    [a[0], a[1]].forEach(function (ang, k) {
      var ex = x + g.rx * Math.cos(ang),
        ey = y + g.ry * Math.sin(ang);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(ex, ey);
      ctx.lineTo(ex, ey + g.h);
      ctx.lineTo(x, y + g.h);
      ctx.closePath();
      ctx.fillStyle = dark(c, k ? 0.3 : 0.46);
      ctx.fill();
    });
  };

  Pie3D.prototype.top = function (i, g, o, lit) {
    var ctx = this.ctx,
      a = this.angles(i),
      c = this.items[i].color;
    var full = a[1] - a[0] >= TAU - 0.001,
      x = g.cx + o.x,
      y = g.cy + o.y;
    topPath(ctx, g, a[0], a[1], o.x, o.y, full);
    var grad = ctx.createRadialGradient(x - g.rx * 0.35, y - g.ry * 0.55, g.rx * 0.05, x, y, g.rx * 1.05);
    grad.addColorStop(0, light(c, lit ? 0.32 : 0.2));
    grad.addColorStop(0.55, c);
    grad.addColorStop(1, dark(c, 0.14));
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
  };

  Pie3D.prototype.draw = function () {
    if (!this.W) return;
    var ctx = this.ctx,
      g = (this.geo = this.geometry(this.tilt)),
      self = this,
      n = this.items.length;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.W, this.H);
    if (!this.total) return;

    ctx.save();
    ctx.translate(g.cx, g.cy + g.ry + g.h + 6);
    ctx.scale(1, 0.2);
    var sh = ctx.createRadialGradient(0, 0, 0, 0, 0, g.rx * 1.05);
    sh.addColorStop(0, 'rgba(20,20,30,.32)');
    sh.addColorStop(0.6, 'rgba(20,20,30,.12)');
    sh.addColorStop(1, 'rgba(20,20,30,0)');
    ctx.fillStyle = sh;
    ctx.fillRect(-g.rx * 1.2, -g.rx * 1.2, g.rx * 2.4, g.rx * 2.4);
    ctx.restore();

    var order = [],
      i;
    for (i = 0; i < n; i++) if (i !== this.hover) order.push(i);
    var offs = this.items.map(function (_, k) {
      return self.offset(k);
    });
    var drawn = order.slice();
    drawn.forEach(function (k) {
      self.wall(k, g, offs[k]);
    });
    drawn.forEach(function (k) {
      self.top(k, g, offs[k], false);
    });
    if (this.hover >= 0) {
      var h = this.hover;
      this.radial(h, g, offs[h]);
      this.wall(h, g, offs[h]);
      this.top(h, g, offs[h], true);
    }

    ctx.save();
    ctx.beginPath();
    for (i = 0; i < n; i++) {
      var a = this.angles(i),
        full = a[1] - a[0] >= TAU - 0.001;
      if (!full) ctx.moveTo(g.cx + offs[i].x, g.cy + offs[i].y);
      ctx.ellipse(g.cx + offs[i].x, g.cy + offs[i].y, g.rx, g.ry, 0, a[0], a[1]);
      if (!full) ctx.closePath();
    }
    ctx.clip();
    var gl = ctx.createLinearGradient(0, g.cy - g.ry, 0, g.cy + g.ry);
    gl.addColorStop(0, 'rgba(255,255,255,.26)');
    gl.addColorStop(0.5, 'rgba(255,255,255,.04)');
    gl.addColorStop(1, 'rgba(0,0,0,.08)');
    ctx.fillStyle = gl;
    ctx.fillRect(0, 0, this.W, this.H);
    ctx.restore();

    if (this.sweep > 0.92) {
      ctx.font = '800 ' + Math.max(11, Math.round(g.rx * 0.075)) + 'px Manrope, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (i = 0; i < n; i++) {
        var share = this.items[i].value / this.total;
        if (share < 0.07) continue;
        var an = this.angles(i),
          mid = (an[0] + an[1]) / 2,
          r = n === 1 ? 0 : 0.6;
        var lx = g.cx + offs[i].x + Math.cos(mid) * g.rx * r,
          ly = g.cy + offs[i].y + Math.sin(mid) * g.ry * r;
        var lite = isLight(this.items[i].color);
        ctx.fillStyle = lite ? 'rgba(0,0,0,.72)' : '#fff';
        ctx.shadowColor = lite ? 'transparent' : 'rgba(0,0,0,.35)';
        ctx.shadowBlur = 4;
        ctx.fillText(Math.round(share * 100) + '%', lx, ly);
        ctx.shadowBlur = 0;
      }
    }
  };

  Pie3D.prototype.step = function () {
    var moving = false,
      self = this,
      k = this.reduce ? 1 : 0.18;
    if (this.sweep < 1) {
      this.sweep = Math.min(1, this.sweep + 0.028);
      moving = true;
    }
    if (Math.abs(this.tilt - this.tiltTarget) > 0.002) {
      this.tilt += (this.tiltTarget - this.tilt) * (this.sweep < 1 ? 0.07 : k);
      moving = true;
    }
    this.pop = this.pop.map(function (p, i) {
      var t = i === self.hover ? 1 : 0;
      if (Math.abs(p - t) > 0.01) {
        moving = true;
        return p + (t - p) * 0.2;
      }
      return t;
    });
    this.draw();
    return moving;
  };

  Pie3D.prototype.start = function () {
    if (this.running || !this.W) return;
    this.running = true;
    var self = this;
    (function loop() {
      if (self.step()) requestAnimationFrame(loop);
      else self.running = false;
    })();
  };

  Pie3D.prototype.setTarget = function (i) {
    this.setHover(i);
  };

  root.Pie3D = Pie3D;
  if (typeof module !== 'undefined') module.exports = Pie3D;
})(typeof window !== 'undefined' ? window : this);
