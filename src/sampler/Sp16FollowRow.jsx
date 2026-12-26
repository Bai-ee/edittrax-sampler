'use client';
// SP-16 preview: EMBER page FOLLOW. The follow action of the shown SCENE or PATTERN: ACT (OFF NEXT PREV FIRST LAST RANDOM OTHER GOTO STOP), COUNT
// plays (scene rules can count BARS), CHANCE %, GOTO target. Plays only while the arrangement is OFF. Presentation only: Sp16Preview owns the state.
import React from 'react';
import { EmberStrip, EmberPageKey, EmberDoneKey } from './Sp16EmberNav';
import { ruleOf, actText, targetText, ACT } from './sp16-bank-follow-timing-view';

/**
 * @param {object} p
 * @param {boolean} p.phone
 * @param {'scene'|'pattern'} p.scope
 * @param {object|undefined} p.rule the stored rule of the scope (undefined = OFF)
 * @param {(scope:'scene'|'pattern')=>void} p.onScope
 * @param {(field:'act'|'count'|'chance'|'target'|'bars', delta:number)=>void} p.onStep
 * @param {()=>void} p.onPage
 * @param {()=>void} p.onDone
 */
export default function Sp16FollowRow({
  phone, scope, rule, onScope, onStep, onPage, onDone,
}) {
  const r = ruleOf(rule);
  const off = r.act === ACT.OFF;
  const goto = r.act === ACT.GOTO;
  return (
    <>
      <EmberStrip id="sp16-follow-row-upper" side="upper" phone={phone} label="Follow action">
        <button id="sp16-follow-scope" type="button" className="sp16-soft" aria-label={`Follow scope ${scope}, switch`}
          onClick={() => onScope(scope === 'scene' ? 'pattern' : 'scene')}>{scope === 'scene' ? 'SCENE' : 'PTN'}</button>
        <button id="sp16-follow-act-minus" type="button" className="sp16-soft" aria-label="Follow action previous" onClick={() => onStep('act', -1)}>-</button>
        <span id="sp16-follow-act-value" className="sp16-soft" data-readonly="1">{`ACT ${actText(r)}`}</span>
        <button id="sp16-follow-act-plus" type="button" className="sp16-soft" aria-label="Follow action next" onClick={() => onStep('act', 1)}>+</button>
        <button id="sp16-follow-count-minus" type="button" className="sp16-soft" aria-label="Follow count down"
          disabled={off || r.count <= 1} onClick={() => onStep('count', -1)}>-</button>
        <span id="sp16-follow-count-value" className="sp16-soft" data-readonly="1">{`CNT ${off ? '--' : r.count}`}</span>
        <button id="sp16-follow-count-plus" type="button" className="sp16-soft" aria-label="Follow count up" disabled={off || r.count >= 64}
          onClick={() => onStep('count', 1)}>+</button>
        {scope === 'scene' && <button id="sp16-follow-bars" type="button" className="sp16-soft" aria-pressed={r.bars}
          aria-label="Count bars instead of plays" disabled={off} onClick={() => onStep('bars', 1)}>BARS</button>}
      </EmberStrip>
      <EmberStrip id="sp16-follow-row-lower" side="lower" phone={phone} label="Follow chance and target">
        <EmberPageKey page="FOLLOW" onPage={onPage} />
        <button id="sp16-follow-chance-minus" type="button" className="sp16-soft" aria-label="Follow chance down"
          disabled={off || r.chance <= 1} onClick={() => onStep('chance', -1)}>-</button>
        <span id="sp16-follow-chance-value" className="sp16-soft" data-readonly="1">{`CHN ${off ? '--' : r.chance}`}</span>
        <button id="sp16-follow-chance-plus" type="button" className="sp16-soft" aria-label="Follow chance up"
          disabled={off || r.chance >= 100} onClick={() => onStep('chance', 1)}>+</button>
        <button id="sp16-follow-target-minus" type="button" className="sp16-soft" aria-label="Follow target down"
          disabled={!goto || r.target <= 0} onClick={() => onStep('target', -1)}>-</button>
        <span id="sp16-follow-target-value" className="sp16-soft" data-readonly="1">{`TO ${goto ? targetText(r, scope) : '--'}`}</span>
        <button id="sp16-follow-target-plus" type="button" className="sp16-soft" aria-label="Follow target up"
          disabled={!goto || r.target >= 63} onClick={() => onStep('target', 1)}>+</button>
        <EmberDoneKey onDone={onDone} />
      </EmberStrip>
    </>
  );
}
