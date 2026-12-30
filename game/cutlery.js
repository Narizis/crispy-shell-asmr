// Physically shaded studio cutlery renderer & swing/scoop motion controller.
// Supports 4 unlockable utensils: 抛光银勺 (silver), 24K 金勺 (gold), 温润木槌 (wood), 和田玉勺 (jade).

export function createCutleryActor() {
  const actor = {
    x: 560,
    y: 440,
    restX: 560,
    restY: 440,
    targetX: 560,
    targetY: 440,
    angle: -0.58,
    restAngle: -0.58,
    lift: 1.0,        // 1.0 resting floating, 0.0 touching surface
    pitch: 0,
    velocity: 0,
    glint: 0,
    strikeTimer: 0,   // > 0 during strike arc
    strikeDur: 0.24,
    dragging: false,
    scoopLoad: 0,     // 0..1 custard/matcha load carried inside spoon bowl
    scoopColor: '#F5DE9E',
    scoopSyrup: '#B95410',
    breathPhase: 0,
  };

  function setRestAnchor(cx, cy, dishR) {
    actor.restX = cx + Math.min(135, dishR * 0.47);
    actor.restY = cy - dishR * 0.60;
    if (actor.strikeTimer <= 0 && !actor.dragging) {
      actor.x = actor.restX;
      actor.y = actor.restY;
    }
  }

  function strikeAt(tx, ty, kick = 1) {
    actor.targetX = tx;
    actor.targetY = ty;
    actor.dragging = false;
    actor.x = tx;
    actor.y = ty;
    actor.lift = 0;
    actor.pitch = -0.42;
    actor.velocity = -3.5 * kick;
    actor.strikeDur = 0.24 / Math.sqrt(kick);
    actor.strikeTimer = actor.strikeDur;
  }

  function startDrag(tx, ty, dishId) {
    actor.dragging = true;
    actor.strikeTimer = 0;
    actor.targetX = tx;
    actor.targetY = ty;
    const palette = {
      grape: ['#DDEC78', '#7A9512'],
      blueberry: ['#AE275A', '#3B0C32'],
      banana: ['#FFE295', '#9C4B13'],
      magnum: ['#FFF9E9', '#C6A675'],
      lamb: ['#FFF7EE', '#F59094'],
      carrot: ['#FFB632', '#D44500'],
      brulee: ['#F6E1A6', '#B6530F'],
      matcha: ['#3E7121', '#284B14'],
      tiramisu: ['#F4E6CC', '#5E3018'],
      lava_cake: ['#4A2012', '#1C0A05'],
      basque: ['#F8E4AE', '#B66A1E'],
      croissant: ['#94B844', '#58781C'],
      galette: ['#ECCD86', '#B67B28'],
      millefeuille: ['#FAF0CE', '#C87822'],
      choux: ['#F4DFB0', '#6B3416'],
      salted_egg: ['#E64D14', '#FF7E1D'],
      guoba: ['#F6B238', '#C8520E'],
      guobaorou: ['#FFE1BE', '#CF791C'],
      eggplant: ['#EFCA80', '#743016'],
      green_eggplant: ['#FFFADE', '#C1A343'],
      roast_pork: ['#E8AF3C', '#9E5414'],
      truffle_soup: ['#EDE2CB', '#8A6B3E'],
      tanghulu: ['#D93B48', '#FF6E7A'],
      peach_jelly: ['#F8CBD6', '#D58C4A'],
      kohakutou: ['#F5B5D2', '#9ED6F4'],
      wax_candy: ['#E24B78', '#8F42B6'],
      gold_ingot: ['#F4CA58', '#5E2B14'],
      popping_egg: ['#FFF5DE', '#D83B5E'],
      smores: ['#FFFDF9', '#4E2410'],
    };
    const colors = palette[dishId] || palette.brulee;
    actor.scoopColor = colors[0];
    actor.scoopSyrup = colors[1];
  }

  function moveDrag(tx, ty, speed) {
    actor.targetX = tx;
    actor.targetY = ty;
    actor.scoopLoad = Math.min(1, actor.scoopLoad + Math.min(0.18, speed * 0.0022));
  }

  function endDrag() {
    actor.dragging = false;
  }

  function resetLoad() {
    actor.pitch = actor.velocity = 0;
    actor.lift = 1;
    actor.angle = actor.restAngle;
    actor.scoopLoad = 0;
    actor.dragging = false;
    actor.strikeTimer = 0;
  }

  function update(dt) {
    actor.breathPhase += dt * 1.9;
    const lean = actor.dragging ? Math.max(-0.32, Math.min(0.32, (actor.targetY - actor.y) / 140)) : 0;
    const steps = Math.ceil(dt * 120);
    for (let i = 0; i < steps; i++) {
      actor.velocity += ((lean - actor.pitch) * 480 - actor.velocity * 23) * dt / steps;
      actor.pitch += actor.velocity * dt / steps;
    }
    actor.glint = Math.sin(actor.x * 0.009 + actor.y * 0.006 + actor.pitch * 3);
    if (actor.dragging) {
      const follow = Math.min(1, dt * 22);
      actor.x += (actor.targetX - actor.x) * follow;
      actor.y += (actor.targetY - actor.y) * follow;
      actor.angle += (-0.72 - actor.angle) * Math.min(1, dt * 14);
      actor.lift += (0.06 - actor.lift) * Math.min(1, dt * 18);
      return;
    }

    actor.scoopLoad = Math.max(0, actor.scoopLoad - dt * 0.65);

    if (actor.strikeTimer > 0) {
      actor.strikeTimer = Math.max(0, actor.strikeTimer - dt);
      const p = 1 - actor.strikeTimer / actor.strikeDur;
      if (p < 0.18) {
        actor.x = actor.targetX;
        actor.y = actor.targetY;
        actor.angle = actor.restAngle - 0.34;
        actor.lift = 0.0;
      } else {
        // Elastic rebound toward hovering rest anchor
        const t = (p - 0.18) / 0.82;
        const ease = t * t * (3 - 2 * t);
        actor.x = actor.targetX + (actor.restX - actor.targetX) * ease;
        actor.y = actor.targetY + (actor.restY - actor.targetY) * ease;
        actor.angle = (actor.restAngle - 0.34) + 0.34 * ease;
        actor.lift = ease;
      }
    } else {
      const floatX = Math.sin(actor.breathPhase) * 4.5;
      const floatY = Math.cos(actor.breathPhase * 0.85) * 6.0;
      const k = Math.min(1, dt * 7);
      actor.x += (actor.restX + floatX - actor.x) * k;
      actor.y += (actor.restY + floatY - actor.y) * k;
      actor.angle += (actor.restAngle + Math.sin(actor.breathPhase * 0.7) * 0.03 - actor.angle) * k;
      actor.lift += (1.0 - actor.lift) * k;
    }
  }

  function drawSpoonShape(ctx, style) {
    // Tip of spoon bowl rests at (0, 0), handle extends toward upper-right (+x, -y) in local space
    // Bowl ellipse center at (26, 0)
    const bowlGrad = ctx.createLinearGradient(-12, -24, 62, 26);
    const shift = actor.glint * 38;
    const handleGrad = ctx.createLinearGradient(120 + shift, -22, 126 + shift, 22);
    let rimStroke = 'rgba(255,255,255,0.85)';
    let innerShadow = 'rgba(55,62,72,0.30)';
    let highlightColor = 'rgba(255,255,255,0.86)';

    if (style === 'gold') {
      bowlGrad.addColorStop(0, '#FFF5CC');
      bowlGrad.addColorStop(0.28, '#E6BF67');
      bowlGrad.addColorStop(0.58, '#BE8B2D');
      bowlGrad.addColorStop(0.82, '#F2D685');
      bowlGrad.addColorStop(1, '#9E6E1F');
      handleGrad.addColorStop(0, '#C89636');
      handleGrad.addColorStop(0.45, '#F9E6A4');
      handleGrad.addColorStop(0.75, '#BD8B2D');
      handleGrad.addColorStop(1, '#E8C56C');
      rimStroke = 'rgba(255, 248, 214, 0.9)';
      innerShadow = 'rgba(112, 72, 12, 0.34)';
      highlightColor = 'rgba(255, 252, 232, 0.92)';
    } else if (style === 'jade') {
      bowlGrad.addColorStop(0, '#F5FBF7');
      bowlGrad.addColorStop(0.32, '#DDEEE5');
      bowlGrad.addColorStop(0.65, '#B2CFC2');
      bowlGrad.addColorStop(0.88, '#D8EAE0');
      bowlGrad.addColorStop(1, '#8EB0A0');
      handleGrad.addColorStop(0, '#B8D4C7');
      handleGrad.addColorStop(0.5, '#EFF8F3');
      handleGrad.addColorStop(1, '#96B8A8');
      rimStroke = 'rgba(255, 255, 255, 0.95)';
      innerShadow = 'rgba(65, 102, 86, 0.24)';
      highlightColor = 'rgba(255, 255, 255, 0.88)';
    } else {
      // Polished Parisian silver
      bowlGrad.addColorStop(0, '#FFFFFF');
      bowlGrad.addColorStop(0.26, '#DFE4EA');
      bowlGrad.addColorStop(0.55, '#9EA6B0');
      bowlGrad.addColorStop(0.80, '#E8ECF1');
      bowlGrad.addColorStop(1, '#868F9A');
      handleGrad.addColorStop(0, '#AEB5BE');
      handleGrad.addColorStop(0.45, '#F7F9FB');
      handleGrad.addColorStop(0.78, '#9DA5AF');
      handleGrad.addColorStop(1, '#DCE1E7');
    }

    // Sculpted slender handle
    ctx.beginPath();
    ctx.moveTo(56, -5.5);
    ctx.bezierCurveTo(106, -4.5, 178, -9.5, 224, -10.5);
    ctx.quadraticCurveTo(244, -10.5, 246, 0);
    ctx.quadraticCurveTo(244, 10.5, 224, 10.5);
    ctx.bezierCurveTo(178, 9.5, 106, 4.5, 56, 5.5);
    ctx.closePath();
    ctx.fillStyle = handleGrad;
    ctx.fill();
    ctx.strokeStyle = rimStroke;
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Specular ridge along handle spine
    ctx.beginPath();
    ctx.moveTo(68, -2);
    ctx.quadraticCurveTo(148, -3.5, 226, -3.5);
    const shine = ctx.createLinearGradient(68, 0, 226, 0);
    shine.addColorStop(0, 'rgba(255,255,255,0.08)');
    shine.addColorStop(0.5 + actor.glint * 0.38, highlightColor);
    shine.addColorStop(1, 'rgba(255,255,255,0.18)');
    ctx.strokeStyle = shine;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Silk accent knot for Jade spoon
    if (style === 'jade') {
      ctx.beginPath();
      ctx.arc(228, 0, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = '#567B6B';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(230, 1);
      ctx.quadraticCurveTo(254, 12, 268, 4);
      ctx.strokeStyle = '#C9A86A';
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }

    // Spoon bowl outer silhouette
    ctx.beginPath();
    ctx.ellipse(26, 0, 34, 21.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = bowlGrad;
    ctx.fill();
    ctx.strokeStyle = rimStroke;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Concave bowl inner well shading
    const wellGrad = ctx.createRadialGradient(29 + actor.glint * 8, 6, 1, 24, 0, 31);
    wellGrad.addColorStop(0, 'rgba(255,255,255,0.95)');
    wellGrad.addColorStop(0.55, innerShadow);
    wellGrad.addColorStop(0.86, 'rgba(37,24,14,0.56)');
    wellGrad.addColorStop(1, 'rgba(255,255,255,0.54)');
    ctx.beginPath();
    ctx.ellipse(25, 0, 27.5, 15.8, 0, 0, Math.PI * 2);
    ctx.fillStyle = wellGrad;
    ctx.fill();

    // Crescent mirror specular reflection on bowl rim
    ctx.beginPath();
    ctx.ellipse(20 + actor.glint * 6, -9.5, 12, 2.1, -0.22, 0, Math.PI * 2);
    ctx.fillStyle = highlightColor;
    ctx.fill();

    // Loaded Stage 2 custard/ganache scoop inside bowl!
    if (actor.scoopLoad > 0.06) {
      const a = Math.min(1, actor.scoopLoad * 1.15);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(22, 0);
      ctx.scale(0.56 + 0.54 * a, 0.48 + 0.56 * a);
      ctx.translate(-22, 0);
      const fillG = ctx.createRadialGradient(17, -7, 1, 23, -2, 26);
      fillG.addColorStop(0, actor.scoopColor);
      fillG.addColorStop(0.4, actor.scoopColor);
      fillG.addColorStop(1, actor.scoopSyrup);
      ctx.beginPath();
      ctx.moveTo(-4, 2);
      ctx.bezierCurveTo(-7, -12, 9, -20, 18, -17);
      ctx.bezierCurveTo(32, -22, 53, -10, 47, 4);
      ctx.bezierCurveTo(44, 19, 2, 23, -4, 2);
      ctx.fillStyle = fillG;
      ctx.fill();
      // Glossy specular dot on the scooped custard
      ctx.beginPath();
      ctx.ellipse(10, -10, 6.5, 1.6, -0.48, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(19, -12);
      ctx.bezierCurveTo(34, -16, 43, -4, 34, 6);
      ctx.strokeStyle = 'rgba(255,249,211,.48)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      for (let i = 0; i < 16; i++) {
        ctx.fillStyle = i % 4 ? actor.scoopSyrup : '#fffbe2';
        ctx.fillRect(21 + Math.cos(i * 4) * i * 1.24, Math.sin(i * 7) * i * 0.8, 1.6, 1);
      }
      ctx.restore();
    }
  }

  function drawWoodMalletShape(ctx) {
    // Handle
    const hGrad = ctx.createLinearGradient(20, -10, 220, 12);
    hGrad.addColorStop(0, '#784A28');
    hGrad.addColorStop(0.45, '#B78152');
    hGrad.addColorStop(0.8, '#8E5B35');
    hGrad.addColorStop(1, '#6B4022');

    ctx.beginPath();
    ctx.moveTo(28, -6.5);
    ctx.lineTo(222, -9.5);
    ctx.quadraticCurveTo(238, -9.5, 240, 0);
    ctx.quadraticCurveTo(238, 9.5, 222, 9.5);
    ctx.lineTo(28, 6.5);
    ctx.closePath();
    ctx.fillStyle = hGrad;
    ctx.fill();

    // Brushed brass ferrule collar
    const brass = ctx.createLinearGradient(24, -10, 44, 10);
    brass.addColorStop(0, '#F6E2A2');
    brass.addColorStop(0.5, '#C4943A');
    brass.addColorStop(1, '#8C641D');
    ctx.fillStyle = brass;
    ctx.fillRect(28, -7.8, 12, 15.6);

    // Turned walnut wooden barrel head perpendicular to handle (striking face centered near (0,0))
    const headGrad = ctx.createLinearGradient(-22, -38, 28, 38);
    headGrad.addColorStop(0, '#D4A578');
    headGrad.addColorStop(0.32, '#A77043');
    headGrad.addColorStop(0.7, '#754625');
    headGrad.addColorStop(1, '#4C2B14');

    ctx.beginPath();
    ctx.roundRect(-16, -34, 44, 68, 15);
    ctx.fillStyle = headGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 232, 200, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Subtle lathe wood grain rings
    ctx.strokeStyle = 'rgba(72, 38, 16, 0.25)';
    ctx.lineWidth = 1.2;
    for (let y = -22; y <= 22; y += 11) {
      ctx.beginPath();
      ctx.moveTo(-12, y);
      ctx.quadraticCurveTo(6, y + 3, 24, y);
      ctx.stroke();
    }

    // Warm satin specular highlight along top edge
    ctx.beginPath();
    ctx.roundRect(-10, -28, 10, 52, 5);
    ctx.fillStyle = 'rgba(255, 242, 220, 0.26)';
    ctx.fill();
  }

  function render(ctx, cutleryId) {
    const scale = 0.94 + actor.lift * 0.08;
    const shadowOffsetX = 3 + actor.lift * 16;
    const shadowOffsetY = 5 + actor.lift * 24;
    const angle = actor.angle + actor.pitch * 0.32;

    // Grounded soft shadow on tabletop/dish
    ctx.save();
    ctx.translate(actor.x + shadowOffsetX, actor.y + shadowOffsetY);
    ctx.rotate(angle + 0.045);
    ctx.scale(0.94, 1 + actor.lift * 0.55);
    ctx.globalAlpha = 0.48 - actor.lift * 0.25;
    const shade = ctx.createLinearGradient(0, -20, 0, 20);
    shade.addColorStop(0, 'rgba(47,24,7,0)');
    shade.addColorStop(0.5, '#331e0e');
    shade.addColorStop(1, 'rgba(47,24,7,0)');
    ctx.fillStyle = shade;
    ctx.fillRect(29, -20, 212, 40);
    ctx.translate(cutleryId === 'wood' ? 6 : 24, 0);
    ctx.scale(1, cutleryId === 'wood' ? 1.12 : 0.68);
    const contact = ctx.createRadialGradient(0, 0, 8, 0, 0, 48);
    contact.addColorStop(0, '#2d1809');
    contact.addColorStop(0.46, 'rgba(45,24,9,.74)');
    contact.addColorStop(1, 'rgba(45,24,9,0)');
    ctx.fillStyle = contact;
    ctx.fillRect(-48, -48, 96, 96);
    ctx.restore();

    // Actual utensil
    ctx.save();
    ctx.translate(actor.x, actor.y);
    ctx.rotate(angle);
    ctx.scale(scale * Math.cos(actor.pitch), scale * (1 + actor.pitch * 0.32));
    if (cutleryId === 'wood') {
      drawWoodMalletShape(ctx);
    } else {
      drawSpoonShape(ctx, cutleryId || 'silver');
    }
    ctx.restore();
  }

  return {
    actor,
    setRestAnchor,
    strikeAt,
    startDrag,
    moveDrag,
    endDrag,
    resetLoad,
    update,
    render,
  };
}
