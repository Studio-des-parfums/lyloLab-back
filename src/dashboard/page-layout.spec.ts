import { PAGE_LAYOUTS } from './page-layout.js';

const formulation = PAGE_LAYOUTS.formulation;

describe('Disposition de la page Formulation', () => {
  it('borne la largeur, retire les doublons et les identifiants invalides', () => {
    expect(
      formulation({
        leftWidth: 90,
        blocks: [
          { id: 'radar', zone: 'left', visible: true },
          { id: 'radar', zone: 'right', visible: true },
          { id: 'Bad Id', zone: 'left' },
          { id: 'table', zone: 'ailleurs', visible: false },
        ],
      }),
    ).toEqual({
      leftWidth: 75,
      blocks: [
        { id: 'radar', zone: 'left', visible: true },
        { id: 'table', zone: 'bottom', visible: false },
      ],
    });
  });

  it('refuse un contenu sans liste de blocs', () => {
    expect(formulation({ leftWidth: 50 })).toBeNull();
    expect(formulation('x')).toBeNull();
  });
});
