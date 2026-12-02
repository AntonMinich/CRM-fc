/**
 * Список голосов участников комитета: участник, его решение, доп. условия и
 * время голоса; не проголосовавшие помечены «Не проголосовал». Используется в
 * карточке комитета и на вкладке «Комитет» карточки сделки.
 */

import { formatCommitteeMoment } from '../../utils/committeeDisplay';
import type { CommitteeVoter } from '../../types';

interface CommitteeVotesListProps {
  voters: CommitteeVoter[];
}

export function CommitteeVotesList({ voters }: CommitteeVotesListProps) {
  return (
    <>
      <ul className="committee-card__votes">
        {voters.map((voter) => (
          <li className="committee-card__vote" key={voter.originalUserId}>
            <span className="committee-card__vote-name">
              {voter.fullName}
              {voter.substituted ? (
                <span className="committee-card__vote-substitution">
                  {' '}
                  замена: {voter.originalFullName}
                </span>
              ) : null}
            </span>
            {voter.vote ? (
              <span className="committee-card__vote-value">
                {voter.vote.decisionLabel}
                {voter.vote.conditionsLabels.length > 0
                  ? `: ${voter.vote.conditionsLabels.join(', ')}`
                  : ''}{' '}
                · {formatCommitteeMoment(voter.vote.updatedAt)}
              </span>
            ) : (
              <span className="committee-card__vote-value committee-card__vote-value--waiting">
                Не проголосовал
              </span>
            )}
          </li>
        ))}
      </ul>
      {voters.length === 0 ? (
        <p className="client-table-state">Состав голосующих не задан</p>
      ) : null}
    </>
  );
}