// Shared input state: written by keyboard/mouse (in Game) and by the touch UI (React).
export const input = {
  moveX: 0, moveY: 0, // joystick: x right, y forward
  lookDX: 0, lookDY: 0, // accumulated look deltas in pixels
  fire: false, aim: false, sprint: false, crouch: false,
  jump: false, reload: false, pick: false, heal: false, nextWeapon: false, prevWeapon: false,
  slot: -1, toggleMap: false, toggleInv: false, pause: false,
  keys: new Set<string>(),
  touch: false,
  reset() {
    this.moveX = this.moveY = 0; this.lookDX = this.lookDY = 0;
    this.fire = this.aim = this.sprint = this.crouch = false;
    this.jump = this.reload = this.pick = this.heal = this.nextWeapon = this.prevWeapon = false;
    this.slot = -1; this.toggleMap = this.toggleInv = false;
    this.keys.clear();
  },
};
