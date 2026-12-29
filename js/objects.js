(function (global) {
  'use strict';

  const FC = (global.FC = global.FC || {});

  const COLORS = {
    white: { hex: '#fff4d6', glow: 'rgba(255, 240, 195, 0.75)', label: 'White' },
    amber: { hex: '#ffbd59', glow: 'rgba(255, 189, 89, 0.78)', label: 'Amber' },
    cyan: { hex: '#57e6ff', glow: 'rgba(87, 230, 255, 0.78)', label: 'Cyan' },
    ruby: { hex: '#ff6b7a', glow: 'rgba(255, 107, 122, 0.78)', label: 'Ruby' }
  };

  class Emitter {
    constructor(cfg) {
      this.id = cfg.id || 'emitter';
      this.x = cfg.x;
      this.y = cfg.y;
      this.angle = cfg.angle || 0; // degrees
      this.color = cfg.color || 'amber';
      this.radius = cfg.radius || 22;
    }

    getDirection() {
      const rad = (this.angle * Math.PI) / 180;
      return { x: Math.cos(rad), y: Math.sin(rad) };
    }
  }

  class Receiver {
    constructor(cfg) {
      this.id = cfg.id || 'receiver';
      this.x = cfg.x;
      this.y = cfg.y;
      this.color = cfg.color || 'amber'; // 'any' accepts all colors
      this.radius = cfg.radius || 24;
      this.lit = false;
      this.charge = 0; // 0..1 smooth visual fill
      this.triggersShutter = cfg.triggersShutter || null;
      this.isRelay = Boolean(cfg.triggersShutter);
    }
  }

  class Capstan {
    constructor(cfg) {
      this.id = cfg.id;
      this.x = cfg.x;
      this.y = cfg.y;
      this.angle = cfg.angle || 0; // degrees, orientation of the mirror line
      this.targetAngle = this.angle;
      this.halfLen = cfg.halfLen || 42;
      this.wheelRadius = cfg.wheelRadius || 48;
      this.stepDeg = cfg.stepDeg || 15;
      this.locked = Boolean(cfg.locked);
      this.links = Array.isArray(cfg.links) ? cfg.links.slice() : [];
      this.kind = cfg.kind || 'mirror'; // 'mirror' | 'prism'
      this.prismColors = cfg.prismColors || ['amber', 'cyan'];
      this.prismSpread = cfg.prismSpread || 32; // degrees offset from incoming ray
      this.tint = cfg.tint || null; // optional color filter
    }

    getMirrorSegment() {
      const rad = (this.angle * Math.PI) / 180;
      const dx = Math.cos(rad) * this.halfLen;
      const dy = Math.sin(rad) * this.halfLen;
      return {
        x1: this.x - dx,
        y1: this.y - dy,
        x2: this.x + dx,
        y2: this.y + dy,
        nx: -Math.sin(rad),
        ny: Math.cos(rad)
      };
    }

    cloneState() {
      return { id: this.id, angle: this.targetAngle };
    }
  }

  class Wall {
    constructor(cfg) {
      this.x1 = cfg.x1;
      this.y1 = cfg.y1;
      this.x2 = cfg.x2;
      this.y2 = cfg.y2;
      this.thickness = cfg.thickness || 10;
    }
  }

  class Shutter {
    constructor(cfg) {
      this.id = cfg.id;
      this.x1 = cfg.x1;
      this.y1 = cfg.y1;
      this.x2 = cfg.x2;
      this.y2 = cfg.y2;
      this.open = false;
      this.openProgress = 0; // 0 closed, 1 open
      this.color = cfg.color || 'amber';
    }
  }

  class BeamSegment {
    constructor(x1, y1, x2, y2, color, intensity) {
      this.x1 = x1;
      this.y1 = y1;
      this.x2 = x2;
      this.y2 = y2;
      this.color = color;
      this.intensity = intensity === undefined ? 1 : intensity;
    }
  }

  class Particle {
    constructor(x, y, vx, vy, color, life) {
      this.x = x;
      this.y = y;
      this.vx = vx;
      this.vy = vy;
      this.color = color;
      this.life = life;
      this.maxLife = life;
    }

    update(dt) {
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.vx *= 0.96;
      this.vy *= 0.96;
      this.life -= dt;
    }
  }

  FC.COLORS = COLORS;
  FC.Emitter = Emitter;
  FC.Receiver = Receiver;
  FC.Capstan = Capstan;
  FC.Wall = Wall;
  FC.Shutter = Shutter;
  FC.BeamSegment = BeamSegment;
  FC.Particle = Particle;
})(window);
