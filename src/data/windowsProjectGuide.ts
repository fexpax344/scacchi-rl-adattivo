export interface CodeAnnotation {
  title: string;
  lines: string;
  explanation: string;
}

export interface WindowsGuideStep {
  id: string;
  number: string;
  title: string;
  subtitle: string;
  fileName: string;
  goal: string;
  theoryPoints: string[];
  code: string;
  annotations: CodeAnnotation[];
  showTensorWidget?: boolean;
  showArchitectureWidget?: boolean;
}

export interface WindowsProjectFile {
  fileName: string;
  role: string;
  content: string;
}

export const WINDOWS_PROJECT_FILES: WindowsProjectFile[] = [
  {
    fileName: 'requirements.txt',
    role: 'Dipendenze Python per GUI desktop Windows, motore regole scacchi e PyTorch RL.',
    content: `PySide6>=6.7.0
python-chess>=1.10.0
torch>=2.3.0
numpy>=1.26.0
`,
  },
  {
    fileName: 'chess_env.py',
    role: 'Ambiente scacchistico conforme a python-chess e codifica della scacchiera in tensori 12x8x8.',
    content: `import chess
import numpy as np
import torch

PIECE_TO_CHANNEL = {
    (chess.PAWN, chess.WHITE): 0,
    (chess.KNIGHT, chess.WHITE): 1,
    (chess.BISHOP, chess.WHITE): 2,
    (chess.ROOK, chess.WHITE): 3,
    (chess.QUEEN, chess.WHITE): 4,
    (chess.KING, chess.WHITE): 5,
    (chess.PAWN, chess.BLACK): 6,
    (chess.KNIGHT, chess.BLACK): 7,
    (chess.BISHOP, chess.BLACK): 8,
    (chess.ROOK, chess.BLACK): 9,
    (chess.QUEEN, chess.BLACK): 10,
    (chess.KING, chess.BLACK): 11,
}

PIECE_VALUES = {
    chess.PAWN: 1.0,
    chess.KNIGHT: 3.2,
    chess.BISHOP: 3.3,
    chess.ROOK: 5.0,
    chess.QUEEN: 9.0,
    chess.KING: 0.0,
}

def board_to_tensor(board: chess.Board) -> torch.Tensor:
    """Converte la scacchiera in un tensore binario (12, 8, 8) per PyTorch."""
    planes = np.zeros((12, 8, 8), dtype=np.float32)
    for square, piece in board.piece_map().items():
        channel = PIECE_TO_CHANNEL[(piece.piece_type, piece.color)]
        rank = 7 - chess.square_rank(square)  # riga 0 in alto (traversa 8)
        file_idx = chess.square_file(square)  # colonna 0 = a
        planes[channel, rank, file_idx] = 1.0
    return torch.from_numpy(planes)

def material_score(board: chess.Board, color: chess.Color) -> float:
    score = 0.0
    for piece in board.piece_map().values():
        val = PIECE_VALUES[piece.piece_type]
        score += val if piece.color == color else -val
    return score

def compute_reward(board_before: chess.Board, board_after: chess.Board, perspective: chess.Color) -> float:
    """Ricompensa terminale (+10/-10) + shaping materiale per velocizzare l'apprendimento."""
    if board_after.is_checkmate():
        winner = not board_after.turn
        return 10.0 if winner == perspective else -10.0
    if board_after.is_stalemate() or board_after.is_insufficient_material():
        return -0.2

    mat_before = material_score(board_before, perspective)
    mat_after = material_score(board_after, perspective)
    check_bonus = 0.15 if board_after.is_check() and board_after.turn != perspective else 0.0
    return float((mat_after - mat_before) * 0.5 + check_bonus - 0.01)
`,
  },
  {
    fileName: 'replay_buffer.py',
    role: 'Memoria persistente delle esperienze (s, a, r, s\', done) con campionamento prioritario e salvataggio su disco.',
    content: `import pickle
import random
from collections import deque
from dataclasses import dataclass
from pathlib import Path
from typing import List
import torch

@dataclass
class Experience:
    state_tensor: torch.Tensor
    move_uci: str
    reward: float
    next_state_tensor: torch.Tensor
    done: bool
    source: str  # "human" | "bot" | "selfplay"
    priority: float = 1.0

class PrioritizedReplayBuffer:
    def __init__(self, capacity: int = 50_000, save_path: str = "memory/replay_buffer.pkl"):
        self.buffer: deque[Experience] = deque(maxlen=capacity)
        self.save_path = Path(save_path)
        self.save_path.parent.mkdir(parents=True, exist_ok=True)
        self.load()

    def push(self, exp: Experience) -> None:
        # Le mosse vincenti dell'utente ricevono priorità più alta per accelerare l'imitazione
        if exp.source == "human" and exp.reward > 0:
            exp.priority = max(exp.priority, 2.5)
        self.buffer.append(exp)

    def sample(self, batch_size: int) -> List[Experience]:
        n = min(batch_size, len(self.buffer))
        if n == 0:
            return []
        weights = [max(0.1, e.priority) for e in self.buffer]
        return random.choices(list(self.buffer), weights=weights, k=n)

    def save(self) -> None:
        with open(self.save_path, "wb") as f:
            pickle.dump(list(self.buffer), f)

    def load(self) -> None:
        if self.save_path.exists():
            with open(self.save_path, "rb") as f:
                items = pickle.load(f)
                self.buffer.extend(items)
`,
  },
  {
    fileName: 'rl_agent.py',
    role: 'Rete Neurale Policy/Value in PyTorch + Q-Table delle posizioni note + aggiornamento TD(0) con Replay.',
    content: `import json
import random
from pathlib import Path
from typing import Dict, Tuple
import chess
import torch
import torch.nn as nn
import torch.optim as optim

from chess_env import board_to_tensor
from replay_buffer import Experience, PrioritizedReplayBuffer

class ChessRLNet(nn.Module):
    """Rete convoluzionale leggera a doppia testa: Value V(s) e Policy Embedding."""
    def __init__(self):
        super().__init__()
        self.backbone = nn.Sequential(
            nn.Conv2d(12, 32, kernel_size=3, padding=1),
            nn.BatchNorm2d(32),
            nn.ReLU(),
            nn.Conv2d(32, 64, kernel_size=3, padding=1),
            nn.BatchNorm2d(64),
            nn.ReLU(),
            nn.Flatten(),
            nn.Linear(64 * 8 * 8, 256),
            nn.ReLU(),
        )
        self.value_head = nn.Sequential(
            nn.Linear(256, 64),
            nn.ReLU(),
            nn.Linear(64, 1),
            nn.Tanh(),  # stima normalizzata tra -1 e +1
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        features = self.backbone(x)
        return self.value_head(features).squeeze(-1)

class ChessRLAgent:
    def __init__(self, model_path: str = "memory/chess_rl.pt", qtable_path: str = "memory/qtable.json"):
        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        self.net = ChessRLNet().to(self.device)
        self.target_net = ChessRLNet().to(self.device)
        self.target_net.load_state_dict(self.net.state_dict())

        self.optimizer = optim.Adam(self.net.parameters(), lr=1e-3)
        self.loss_fn = nn.SmoothL1Loss()

        self.model_path = Path(model_path)
        self.qtable_path = Path(qtable_path)
        self.model_path.parent.mkdir(parents=True, exist_ok=True)

        self.q_table: Dict[str, Dict[str, float]] = {}
        self.epsilon = 0.80
        self.epsilon_min = 0.05
        self.epsilon_decay = 0.985
        self.gamma = 0.92
        self.alpha = 0.20

        self.replay = PrioritizedReplayBuffer()
        self.load()

    def state_key(self, board: chess.Board) -> str:
        return " ".join(board.fen().split(" ")[:3])

    @torch.no_grad()
    def evaluate_leaf(self, board: chess.Board, perspective: chess.Color) -> float:
        if board.is_checkmate():
            return -10.0 if board.turn == perspective else 10.0
        if board.is_stalemate() or board.is_insufficient_material():
            return -0.2
        tensor = board_to_tensor(board).unsqueeze(0).to(self.device)
        return float(self.net(tensor).item()) * (1.0 if perspective == chess.WHITE else -1.0)

    def alpha_beta(
        self,
        board: chess.Board,
        depth: int,
        alpha: float,
        beta: float,
        maximizing: bool,
        perspective: chess.Color,
    ) -> float:
        if depth <= 0 or board.is_game_over():
            return self.evaluate_leaf(board, perspective)

        moves = sorted(
            board.legal_moves,
            key=lambda m: 1 if board.is_capture(m) else 0,
            reverse=True,
        )
        if maximizing:
            best = -1e9
            for mv in moves:
                board.push(mv)
                val = self.alpha_beta(board, depth - 1, alpha, beta, False, perspective)
                board.pop()
                best = max(best, val)
                alpha = max(alpha, best)
                if alpha >= beta:
                    break
            return best
        else:
            best = 1e9
            for mv in moves:
                board.push(mv)
                val = self.alpha_beta(board, depth - 1, alpha, beta, True, perspective)
                board.pop()
                best = min(best, val)
                beta = min(beta, best)
                if alpha >= beta:
                    break
            return best

    @torch.no_grad()
    def evaluate_move(self, board: chess.Board, move: chess.Move, perspective: chess.Color, depth: int = 2) -> float:
        key = self.state_key(board)
        q_mem = self.q_table.get(key, {}).get(move.uci(), 0.0)

        board.push(move)
        if board.is_checkmate():
            board.pop()
            return 10.0
        v_search = self.alpha_beta(board, depth - 1, -1e9, 1e9, False, perspective)
        board.pop()
        return q_mem + v_search

    def select_move(self, board: chess.Board, depth: int = 2) -> Tuple[chess.Move, str]:
        legal = list(board.legal_moves)
        if random.random() < self.epsilon:
            return random.choice(legal), "EXPLORE"

        perspective = board.turn
        scored = [(self.evaluate_move(board, mv, perspective, depth=depth), mv) for mv in legal]
        scored.sort(key=lambda item: item[0], reverse=True)
        return scored[0][1], "EXPLOIT"

    def learn_step(self, batch_size: int = 32) -> float:
        batch = self.replay.sample(batch_size)
        if not batch:
            return 0.0

        states = torch.stack([e.state_tensor for e in batch]).to(self.device)
        next_states = torch.stack([e.next_state_tensor for e in batch]).to(self.device)
        rewards = torch.tensor([e.reward for e in batch], dtype=torch.float32, device=self.device)
        dones = torch.tensor([float(e.done) for e in batch], dtype=torch.float32, device=self.device)

        preds = self.net(states)
        with torch.no_grad():
            next_vals = self.target_net(next_states)
            targets = torch.clamp((rewards / 10.0) + self.gamma * (1.0 - dones) * next_vals, -1.0, 1.0)

        loss = self.loss_fn(preds, targets)
        self.optimizer.zero_grad()
        loss.backward()
        self.optimizer.step()
        return float(loss.item())

    def update_q_table(self, state_key: str, move_uci: str, reward: float, next_key: str, done: bool) -> None:
        row = self.q_table.setdefault(state_key, {})
        old_q = row.get(move_uci, 0.0)
        max_next = max(self.q_table.get(next_key, {}).values(), default=0.0)
        target = reward + (0.0 if done else self.gamma * max_next)
        row[move_uci] = old_q + self.alpha * (target - old_q)

    def sync_target(self) -> None:
        self.target_net.load_state_dict(self.net.state_dict())
        self.epsilon = max(self.epsilon_min, self.epsilon * self.epsilon_decay)

    def save(self) -> None:
        torch.save(
            {"net": self.net.state_dict(), "epsilon": self.epsilon},
            self.model_path,
        )
        with open(self.qtable_path, "w", encoding="utf-8") as f:
            json.dump(self.q_table, f)
        self.replay.save()

    def load(self) -> None:
        if self.model_path.exists():
            ckpt = torch.load(self.model_path, map_location=self.device)
            self.net.load_state_dict(ckpt["net"])
            self.target_net.load_state_dict(ckpt["net"])
            self.epsilon = float(ckpt.get("epsilon", self.epsilon))
        if self.qtable_path.exists():
            with open(self.qtable_path, "r", encoding="utf-8") as f:
                self.q_table = json.load(f)
`,
  },
  {
    fileName: 'trainer_worker.py',
    role: 'QThread dedicato per eseguire il calcolo RL e le sessioni di Self-Play senza congelare l\'interfaccia Windows.',
    content: `import chess
from PySide6.QtCore import QThread, Signal

from chess_env import board_to_tensor, compute_reward
from replay_buffer import Experience
from rl_agent import ChessRLAgent

class BotMoveWorker(QThread):
    move_ready = Signal(str, str, float)  # move_uci, strategy, loss

    def __init__(self, agent: ChessRLAgent, fen: str):
        super().__init__()
        self.agent = agent
        self.fen = fen

    def run(self) -> None:
        board = chess.Board(self.fen)
        if board.is_game_over():
            return
        before_tensor = board_to_tensor(board)
        before_board = board.copy()
        state_key = self.agent.state_key(board)

        move, strategy = self.agent.select_move(board)
        board.push(move)

        after_tensor = board_to_tensor(board)
        reward = compute_reward(before_board, board, before_board.turn)
        done = board.is_game_over()

        self.agent.update_q_table(state_key, move.uci(), reward, self.agent.state_key(board), done)
        self.agent.replay.push(
            Experience(
                state_tensor=before_tensor,
                move_uci=move.uci(),
                reward=reward,
                next_state_tensor=after_tensor,
                done=done,
                source="bot",
            )
        )
        loss = self.agent.learn_step(batch_size=32)
        if done:
            self.agent.sync_target()
            self.agent.save()

        self.move_ready.emit(move.uci(), strategy, loss)

class SelfPlayWorker(QThread):
    progress = Signal(int, int, float)  # current_ep, total_ep, epsilon
    finished_all = Signal()

    def __init__(self, agent: ChessRLAgent, episodes: int = 20):
        super().__init__()
        self.agent = agent
        self.episodes = episodes

    def run(self) -> None:
        for ep in range(1, self.episodes + 1):
            board = chess.Board()
            plies = 0
            while not board.is_game_over() and plies < 80:
                before = board.copy()
                t_before = board_to_tensor(before)
                s_key = self.agent.state_key(before)

                mv, _ = self.agent.select_move(board)
                board.push(mv)
                plies += 1

                t_after = board_to_tensor(board)
                reward = compute_reward(before, board, before.turn)
                done = board.is_game_over() or plies >= 80

                self.agent.update_q_table(s_key, mv.uci(), reward, self.agent.state_key(board), done)
                self.agent.replay.push(
                    Experience(t_before, mv.uci(), reward, t_after, done, source="selfplay")
                )
                self.agent.learn_step(batch_size=24)

            self.agent.sync_target()
            self.progress.emit(ep, self.episodes, self.agent.epsilon)

        self.agent.save()
        self.finished_all.emit()
`,
  },
  {
    fileName: 'main_window.py',
    role: 'Finestra nativa Windows in PySide6 con scacchiera interattiva, telemetria RL e salvataggio automatico delle tue mosse.',
    content: `import sys
import chess
from PySide6.QtCore import Qt
from PySide6.QtWidgets import (
    QApplication,
    QGridLayout,
    QHBoxLayout,
    QLabel,
    QMainWindow,
    QPushButton,
    QVBoxLayout,
    QWidget,
)

from chess_env import board_to_tensor, compute_reward
from replay_buffer import Experience
from rl_agent import ChessRLAgent
from trainer_worker import BotMoveWorker, SelfPlayWorker

UNICODE_PIECES = {
    "P": "♙", "N": "♘", "B": "♗", "R": "♖", "Q": "♕", "K": "♔",
    "p": "♟", "n": "♞", "b": "♝", "r": "♜", "q": "♛", "k": "♚",
}

class ChessMainWindow(QMainWindow):
    def __init__(self):
        super().__init__()
        self.setWindowTitle("Scacchi RL — Avversario Evolutivo Windows")
        self.resize(980, 680)

        self.board = chess.Board()
        self.agent = ChessRLAgent()
        self.selected_square = None
        self.worker = None

        root = QWidget()
        self.setCentralWidget(root)
        main_layout = QHBoxLayout(root)

        # Griglia scacchiera 8x8
        board_container = QWidget()
        self.grid = QGridLayout(board_container)
        self.grid.setSpacing(0)
        self.squares = {}
        for r in range(8):
            for c in range(8):
                sq = chess.square(c, 7 - r)
                btn = QPushButton()
                btn.setFixedSize(68, 68)
                btn.clicked.connect(lambda _=False, s=sq: self.on_square_clicked(s))
                self.grid.addWidget(btn, r, c)
                self.squares[sq] = btn
        main_layout.addWidget(board_container)

        # Pannello laterale RL
        side = QVBoxLayout()
        self.status_label = QLabel("Tocca al Bianco (Tu)")
        self.metrics_label = QLabel(f"Epsilon: {self.agent.epsilon:.3f} | Memoria: {len(self.agent.replay.buffer)}")
        btn_new = QPushButton("Nuova Partita")
        btn_new.clicked.connect(self.reset_game)
        btn_train = QPushButton("Allena Self-Play (+10 partite)")
        btn_train.clicked.connect(self.run_self_play)

        side.addWidget(self.status_label)
        side.addWidget(self.metrics_label)
        side.addWidget(btn_new)
        side.addWidget(btn_train)
        side.addStretch()
        main_layout.addLayout(side)

        self.refresh_board()

    def refresh_board(self) -> None:
        for sq, btn in self.squares.items():
            r, c = chess.square_rank(sq), chess.square_file(sq)
            is_light = (r + c) % 2 == 1
            bg = "#EAE2D1" if is_light else "#5C7A67"
            if sq == self.selected_square:
                bg = "#F59E0B"
            piece = self.board.piece_at(sq)
            btn.setText(UNICODE_PIECES.get(piece.symbol(), "") if piece else "")
            btn.setStyleSheet(f"background-color: {bg}; font-size: 34px; border: none; color: #111827;")

        self.metrics_label.setText(
            f"Epsilon: {self.agent.epsilon:.3f} | Memoria: {len(self.agent.replay.buffer)} | Q-Stati: {len(self.agent.q_table)}"
        )

    def on_square_clicked(self, sq: int) -> None:
        if self.board.turn != chess.WHITE or self.board.is_game_over():
            return
        if self.selected_square is None:
            piece = self.board.piece_at(sq)
            if piece and piece.color == chess.WHITE:
                self.selected_square = sq
                self.refresh_board()
            return

        move = chess.Move(self.selected_square, sq)
        if move not in self.board.legal_moves:
            # Gestione promozione automatica a Regina per semplicità GUI
            promo = chess.Move(self.selected_square, sq, promotion=chess.QUEEN)
            move = promo if promo in self.board.legal_moves else move

        if move in self.board.legal_moves:
            before = self.board.copy()
            t_before = board_to_tensor(before)
            s_key = self.agent.state_key(before)

            self.board.push(move)
            t_after = board_to_tensor(self.board)
            reward = compute_reward(before, self.board, chess.WHITE)
            done = self.board.is_game_over()

            # Impara dalle mosse forti dell'utente nel Replay Buffer
            self.agent.update_q_table(s_key, move.uci(), reward, self.agent.state_key(self.board), done)
            self.agent.replay.push(Experience(t_before, move.uci(), reward, t_after, done, source="human"))
            self.agent.learn_step(batch_size=16)

            self.selected_square = None
            self.refresh_board()
            if not done:
                self.trigger_bot_move()
            else:
                self.status_label.setText("Partita terminata!")
                self.agent.sync_target()
                self.agent.save()
        else:
            self.selected_square = None
            self.refresh_board()

    def trigger_bot_move(self) -> None:
        self.status_label.setText("Il modello RL sta valutando le mosse...")
        self.worker = BotMoveWorker(self.agent, self.board.fen())
        self.worker.move_ready.connect(self.on_bot_move)
        self.worker.start()

    def on_bot_move(self, move_uci: str, strategy: str, loss: float) -> None:
        self.board.push_uci(move_uci)
        self.refresh_board()
        if self.board.is_game_over():
            self.status_label.setText("Partita terminata!")
        else:
            self.status_label.setText(f"Bot ha giocato {move_uci} ({strategy}) · Loss: {loss:.4f}")

    def run_self_play(self) -> None:
        self.status_label.setText("Allenamento Self-Play in corso...")
        self.sp_worker = SelfPlayWorker(self.agent, episodes=10)
        self.sp_worker.progress.connect(
            lambda ep, tot, eps: self.status_label.setText(f"Self-Play: {ep}/{tot} · ε={eps:.3f}")
        )
        self.sp_worker.finished_all.connect(self.refresh_board)
        self.sp_worker.start()

    def reset_game(self) -> None:
        self.board.reset()
        self.selected_square = None
        self.status_label.setText("Tocca al Bianco (Tu)")
        self.refresh_board()

if __name__ == "__main__":
    app = QApplication(sys.argv)
    win = ChessMainWindow()
    win.show()
    sys.exit(app.exec())
`,
  },
];

export const WINDOWS_GUIDE_STEPS: WindowsGuideStep[] = [
  {
    id: 'step-1-arch',
    number: '01',
    title: 'Architettura App Desktop & Threading (PySide6)',
    subtitle: 'Come separare la UI nativa Windows dall’inferenza PyTorch senza bloccare la finestra',
    fileName: 'main_window.py + trainer_worker.py',
    goal: 'Capire perché in Windows un calcolo neurale o una sessione di Self-Play non deve mai girare sul thread grafico principale.',
    theoryPoints: [
      'In PySide6 (Qt per Windows), il Main Thread gestisce clic, ridisegno della scacchiera ed eventi di sistema. Se esegui un ciclo PyTorch direttamente dentro on_square_clicked(), Windows mostra "Non risponde".',
      'La soluzione standard è il pattern Signal/Slot su QThread: la finestra invia la stringa FEN a BotMoveWorker, che calcola in background ed emette move_ready(uci, strategy, loss) al termine.',
      'Lo stato della partita resta incapsulato in chess.Board() (libreria python-chess), garantendo mosse legali al 100% (arrocco, en passant, promozioni) senza riscrivere le regole a mano.',
    ],
    showArchitectureWidget: true,
    code: WINDOWS_PROJECT_FILES[4].content.split('    def trigger_bot_move')[1]
      ? `def trigger_bot_move(self) -> None:
    self.status_label.setText("Il modello RL sta valutando le mosse...")
    # Esegue PyTorch su un thread separato per non congelare la GUI Windows
    self.worker = BotMoveWorker(self.agent, self.board.fen())
    self.worker.move_ready.connect(self.on_bot_move)
    self.worker.start()

def on_bot_move(self, move_uci: str, strategy: str, loss: float) -> None:
    # Questo slot viene richiamato automaticamente sul Main Thread Qt
    self.board.push_uci(move_uci)
    self.refresh_board()
    self.status_label.setText(f"Bot: {move_uci} ({strategy}) · Loss: {loss:.4f}")`
      : '',
    annotations: [
      {
        title: 'QThread vs Funzione Sincrona',
        lines: 'Righe 3–6',
        explanation:
          'BotMoveWorker eredita da QThread. Chiamando .start() Qt crea un thread OS nativo su Windows, esegue run() e mantiene la UI fluida a 60fps.',
      },
      {
        title: 'Comunicazione Thread-Safe',
        lines: 'Righe 5 e 8',
        explanation:
          'Non si modifica mai un widget Qt da dentro run(). Il segnale move_ready trasferisce in sicurezza i dati al Main Thread dove on_bot_move aggiorna la scacchiera.',
      },
    ],
  },
  {
    id: 'step-2-tensor',
    number: '02',
    title: 'Rappresentazione Scacchiera: Tensori 12×8×8',
    subtitle: 'Come trasformare una scacchiera in una matrice numerica comprensibile da PyTorch',
    fileName: 'chess_env.py',
    goal: 'Vedere esattamente come una posizione FEN diventa un tensore tridimensionale (12 canali, 8 righe, 8 colonne).',
    theoryPoints: [
      'Una rete neurale non legge lettere come "Nf3" o "e4": ha bisogno di tensori numerici a dimensione fissa.',
      'Usiamo 12 "piani" binari (6 tipi di pezzi Bianchi + 6 tipi di pezzi Neri). Ogni piano è una scacchiera 8×8 fatta solo di 0 e 1: vale 1 dove è presente quel pezzo specifico.',
      'Questa rappresentazione preserva la geometria spaziale 2D della scacchiera, permettendo ai filtri convoluzionali (Conv2d) di riconoscere diagonali, colonne aperte e strutture di pedoni.',
    ],
    showTensorWidget: true,
    code: WINDOWS_PROJECT_FILES[1].content,
    annotations: [
      {
        title: 'Mappa dei 12 Canali',
        lines: 'PIECE_TO_CHANNEL',
        explanation:
          'I canali 0–5 codificano i pezzi Bianchi (P, N, B, R, Q, K) e i canali 6–11 i pezzi Neri. Ogni casa occupata accende esattamente 1 bit in un solo canale.',
      },
      {
        title: 'Reward Shaping Bilanciato',
        lines: 'compute_reward()',
        explanation:
          'Oltre a +10 per scacco matto e -10 per sconfitta, diamo piccoli segnali immediati per guadagno di materiale e scacco al re: senza questi, all’inizio il modello riceverebbe quasi solo zeri.',
      },
    ],
  },
  {
    id: 'step-3-network',
    number: '03',
    title: 'Rete Policy/Value & Q-Learning in PyTorch',
    subtitle: 'Il cuore matematico dell’avversario: combinare memoria esatta (Q-Table) e generalizzazione neurale',
    fileName: 'rl_agent.py',
    goal: 'Comprendere l’equazione di Bellman, la differenza tra Esplorazione (ε) e Sfruttamento, e la rete target stabile.',
    theoryPoints: [
      'Negli scacchi esistono ~10^40 posizioni: una Q-Table pura ricorda benissimo le tue aperture ricorrenti, ma non sa valutare il mediogioco mai visto.',
      'Uniamo quindi due forze: una Q-Table per la memoria esatta delle posizioni note + una CNN PyTorch (ChessRLNet) che stima il valore V(s) di qualsiasi scacchiera nuova.',
      'Usiamo due reti gemelle (net e target_net) sincronizzate a fine partita: questo stabilizza i target di Bellman evitando che l’agente insegua un bersaglio che cambia ad ogni step.',
    ],
    code: WINDOWS_PROJECT_FILES[3].content,
    annotations: [
      {
        title: 'Equazione di Bellman & Target Stabile',
        lines: 'learn_step()',
        explanation:
          'Target = r + γ * (1 - done) * V_target(s\'). La funzione SmoothL1Loss (Huber Loss) riduce gli sbalzi dovuti a catture improvvise.',
      },
      {
        title: 'Strategia ε-Greedy',
        lines: 'select_move()',
        explanation:
          'Con probabilità ε esplora una mossa casuale per scoprire nuove idee; con probabilità 1-ε sceglie la mossa con Q(s,a) + V(s\') più alto. A fine partita ε decade verso 0.05.',
      },
    ],
  },
  {
    id: 'step-4-replay',
    number: '04',
    title: 'Experience Replay Buffer & Memoria Persistente',
    subtitle: 'Come il bot ricorda le partite passate e impara prioritariamente dalle tue mosse migliori',
    fileName: 'replay_buffer.py',
    goal: 'Impedire l’oblio catastrofico (catastrophic forgetting) salvando e campionando le esperienze su disco Windows.',
    theoryPoints: [
      'Se la rete si allenasse solo sull’ultima mossa giocata, dimenticherebbe subito le lezioni imparate 5 minuti prima.',
      'Il Replay Buffer accumula fino a 50.000 transizioni (stato, mossa, ricompensa, stato successivo, esito) e ad ogni turno campiona un mini-batch casuale mescolando esperienze vecchie e nuove.',
      'Le transizioni con source="human" che generano vantaggio (reward > 0) ottengono priorità 2.5×: il bot ri-studia più spesso le tue mosse migliori per assorbire il tuo stile.',
    ],
    code: WINDOWS_PROJECT_FILES[2].content,
    annotations: [
      {
        title: 'Priorità sulle Tue Mosse Vincenti',
        lines: 'push() & sample()',
        explanation:
          'random.choices(..., weights=weights) fa sì che le tue sequenze forti vengano estratte più frequentemente nei mini-batch PyTorch.',
      },
      {
        title: 'Persistenza Locale su Windows',
        lines: 'save() & load()',
        explanation:
          'Salva il buffer su memory/replay_buffer.pkl e i pesi su memory/chess_rl.pt così quando riapri l’app il giorno dopo l’avversario riparte dal livello raggiunto.',
      },
    ],
  },
  {
    id: 'step-5-training',
    number: '05',
    title: 'Loop di Addestramento: Self-Play + Partite Umane',
    subtitle: 'Come far crescere la forza del modello sia giocando contro te stesso sia in background',
    fileName: 'trainer_worker.py',
    goal: 'Orchestrare episodi automatici Self-Play che accelerano la convergenza tra una sfida umana e l’altra.',
    theoryPoints: [
      'Giocare solo contro un umano richiede centinaia di ore per raccogliere abbastanza dati. Il Self-Play permette al bot di simulare decine di partite complete contro una copia di se stesso in pochi secondi.',
      'Mettiamo un tetto massimo di 80 semimosse (plies) per episodio durante il Self-Play rapido così le partite con re solitari non durano all’infinito.',
      'Combinando Self-Play (esplorazione ampia) e partite umane (imitazione tattica mirata), l’avversario impara prima le basi materiali e poi le tue aperture preferite.',
    ],
    code: WINDOWS_PROJECT_FILES[4].content,
    annotations: [
      {
        title: 'SelfPlayWorker Asincrono',
        lines: 'class SelfPlayWorker',
        explanation:
          'Emette un segnale progress(episodio, totale, epsilon) dopo ogni partita simulata, permettendo alla UI di mostrare una barra di avanzamento reale.',
      },
      {
        title: 'Aggiornamento Target Net & Decay',
        lines: 'self.agent.sync_target()',
        explanation:
          'Alla fine di ogni episodio i pesi vengono copiati nella target_net e epsilon scende gradualmente: il bot diventa sempre più determinato.',
      },
    ],
  },
  {
    id: 'step-6-packaging',
    number: '06',
    title: 'Packaging Windows Eseguibile (.exe)',
    subtitle: 'Come compilare il progetto Python in un programma Windows autonomo pronto da lanciare',
    fileName: 'build_windows.ps1',
    goal: 'Creare un eseguibile Windows (.exe) con PyInstaller mantenendo separata la cartella memory/ persistente.',
    theoryPoints: [
      'Scarica lo ZIP dalla sezione "Esporta Progetto" ed estrailo in una cartella locale (es. C:\\ScacchiRL).',
      'Crea un ambiente virtuale isolato (venv) in PowerShell così PyTorch e PySide6 non sporcano il Python globale di sistema.',
      'Usa PyInstaller in modalità --onedir (più veloce all’avvio rispetto a --onefile con PyTorch) lasciando la cartella memory/ esterna all’.exe in modo che i progressi vengano salvati.',
    ],
    code: `# 1. Apri PowerShell nella cartella estratta del progetto
python -m venv .venv
.\\.venv\\Scripts\\Activate.ps1

# 2. Installa le dipendenze (PySide6, python-chess, PyTorch)
pip install -r requirements.txt

# 3. Avvia subito l'app nativa Windows in sviluppo
python main_window.py

# 4. (Opzionale) Compila l'eseguibile Windows autonomo (.exe)
pip install pyinstaller
pyinstaller --noconfirm --windowed --name "ScacchiRL" main_window.py

# Troverai l'eseguibile in: dist\\ScacchiRL\\ScacchiRL.exe
# I file appresi verranno salvati nella cartella memory\\ accanto all'.exe`,
    annotations: [
      {
        title: 'Perché --onedir invece di --onefile',
        lines: 'pyinstaller --windowed',
        explanation:
          'PyTorch pesa diverse centinaia di MB: con --onefile Windows dovrebbe scompattare le DLL in %TEMP% ad ogni avvio (10+ secondi). Con --onedir l’app si apre istantaneamente.',
      },
      {
        title: 'Memoria Esterna Modificabile',
        lines: 'memory/chess_rl.pt',
        explanation:
          'Tenendo memory/ fuori dal bundle puoi fare backup, resettare il cervello eliminando i file .pt/.pkl o condividere i pesi addestrati con un amico.',
      },
    ],
  },
];
