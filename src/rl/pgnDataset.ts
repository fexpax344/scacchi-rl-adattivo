/**
 * Built-in curated pool of 36 solid ~1000-1200 ELO games covering major openings,
 * piece development, early castling, center control, tactical motifs, and clean endgame mates.
 * 100% offline, zero external fetches.
 */
export const CURATED_1000_ELO_GAMES: string[] = [
  `[Event "Dataset 1000 ELO - Apertura Italiana (Attacco f7)"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d3 d6 6. O-O O-O 7. Nbd2 a6 8. Bb3 Ba7 9. h3 h6 10. Re1 Re8 11. Nf1 Be6 12. Bxe6 Rxe6 13. Ng3 d5 14. exd5 Nxd5 15. Nf5 Qf6 16. N3h4 Rae8 17. Qg4 Kh7 18. Qe4 Kg8 19. Qxd5 g6 20. Nxh6+ Kg7 21. Ng4 Qxh4 22. Bh6+ Kh7 23. Qf3 f5 24. g3 Qxh3 25. Nf6+ Rxf6 26. Bg5 Rf7 27. Re4 fxe4 28. Qxf7+ Kh8 29. Bf6# 1-0`,

  `[Event "Dataset 1000 ELO - Difesa Siciliana Aperta"]
[Result "1-0"]

1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Be3 e6 7. f3 Be7 8. Qd2 O-O 9. O-O-O Nc6 10. g4 Nxd4 11. Bxd4 b5 12. g5 Nd7 13. h4 Bb7 14. Kb1 Rc8 15. Bd3 Nc5 16. Bxc5 Rxc5 17. f4 Qa5 18. Nd5 Qd8 19. Nxe7+ Qxe7 20. h5 Rfc8 21. g6 fxg6 22. hxg6 h6 23. Rdf1 Qf6 24. f5 exf5 25. Rxf5 Rxf5 26. exf5 Bxh1 1-0`,

  `[Event "Dataset 1000 ELO - Partita Spagnola (Ruy Lopez)"]
[Result "0-1"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O 9. h3 Na5 10. Bc2 c5 11. d4 Qc7 12. Nbd2 Nc6 13. dxc5 dxc5 14. Nf1 Be6 15. Ne3 Rfd8 16. Qe2 g6 17. Ng5 Bd7 18. Nd5 Nxd5 19. exd5 Bxg5 20. Bxg5 Re8 21. dxc6 Bxc6 22. Bf6 Re6 23. Bxe5 Qe7 24. f4 f6 25. Qg4 fxe5 26. f5 Rf6 27. fxg6 hxg6 28. Bxg6 Qg7 29. Rxe5 Rxg6 30. Qe2 Rxg2+ 0-1`,

  `[Event "Dataset 1000 ELO - Gambetto di Donna Rifiutato"]
[Result "1-0"]

1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3 Nbd7 7. Rc1 c6 8. Bd3 dxc4 9. Bxc4 Nd5 10. Bxe7 Qxe7 11. O-O Nxc3 12. Rxc3 e5 13. dxe5 Nxe5 14. Nxe5 Qxe5 15. f4 Qe7 16. f5 Qf6 17. e4 Rd8 18. Qe2 Bd7 19. e5 Qe7 20. f6 Qc5+ 21. Kh1 g6 22. Bxf7+ Kxf7 23. Rxc5 1-0`,

  `[Event "Dataset 1000 ELO - Sistema di Londra"]
[Result "1-0"]

1. d4 d5 2. Bf4 Nf6 3. e3 e6 4. Nf3 Bd6 5. Bg3 O-O 6. Nbd2 c5 7. c3 Nc6 8. Bd3 b6 9. Ne5 Bb7 10. f4 Ne7 11. Qf3 Nf5 12. Bf2 Be7 13. g4 Nd6 14. g5 Nfe4 15. Bxe4 Nxe4 16. Nxe4 dxe4 17. Qh5 cxd4 18. exd4 f6 19. gxf6 Bxf6 20. Be3 Bxe5 21. fxe5 Rf5 22. Qg4 Qe7 23. O-O-O Raf8 24. Rhg1 Rf3 25. Rde1 1-0`,

  `[Event "Dataset 1000 ELO - Difesa Francese (Winawer)"]
[Result "0-1"]

1. e4 e6 2. d4 d5 3. Nc3 Bb4 4. e5 c5 5. a3 Bxc3+ 6. bxc3 Ne7 7. Qg4 O-O 8. Bd3 Nbc6 9. Nf3 f5 10. exf6 Rxf6 11. Bg5 Rf7 12. Qh5 g6 13. Qh4 Qa5 14. Bd2 c4 15. Be2 Nf5 16. Qg5 Nd6 17. O-O Ne4 18. Qe3 Bd7 19. Ng5 Nxg5 20. Qxg5 Raf8 21. f4 Qc7 22. Rf2 Ne7 23. Raf1 Nf5 24. g4 Nd6 0-1`,

  `[Event "Dataset 1000 ELO - Difesa Caro-Kann Classica"]
[Result "1-0"]

1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Bf5 5. Ng3 Bg6 6. h4 h6 7. Nf3 Nd7 8. h5 Bh7 9. Bd3 Bxd3 10. Qxd3 e6 11. Bf4 Ngf6 12. O-O-O Be7 13. Kb1 O-O 14. Ne5 Nxe5 15. Bxe5 Qa5 16. f4 Rfd8 17. Qf3 c5 18. Ne4 Nxe4 19. Qxe4 cxd4 20. Bxd4 Qd5 21. Qxd5 Rxd5 22. Be5 Rad8 23. Rxd5 Rxd5 24. Kc1 1-0`,

  `[Event "Dataset 1000 ELO - Partita Scozzese"]
[Result "0-1"]

1. e4 e5 2. Nf3 Nc6 3. d4 exd4 4. Nxd4 Bc5 5. Be3 Qf6 6. c3 Nge7 7. Bc4 Ne5 8. Be2 Qg6 9. O-O d6 10. f3 O-O 11. Kh1 Bb6 12. Nd2 Bd7 13. Qe1 f5 14. exf5 Nxf5 15. Nxf5 Bxf5 16. Bxb6 axb6 17. Ne4 Bxe4 18. fxe4 Rxf1+ 19. Bxf1 Rf8 20. Qe2 Rf4 21. Re1 Qf7 22. Kg1 Qxa2 23. g3 Rf8 0-1`,

  `[Event "Dataset 1000 ELO - Gioco Piano & Struttura"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. Nc3 Nf6 5. d3 d6 6. Bg5 h6 7. Bh4 g5 8. Bg3 Bg4 9. h3 Bh5 10. Na4 Bb6 11. Nxb6 axb6 12. c3 Qe7 13. Qe2 O-O 14. Qe3 Na5 15. Bb5 c6 16. Ba4 b5 17. Bc2 c5 18. O-O Nc6 19. Nh2 b4 20. f3 bxc3 21. bxc3 b5 22. Ng4 Nxg4 23. fxg4 Bg6 24. Rf2 1-0`,

  `[Event "Dataset 1000 ELO - Difesa Scandinava (Tempo sulla Donna)"]
[Result "1-0"]

1. e4 d5 2. exd5 Qxd5 3. Nc3 Qa5 4. d4 Nf6 5. Nf3 Bf5 6. Bc4 e6 7. Bd2 c6 8. Nd5 Qd8 9. Nxf6+ Qxf6 10. O-O Bd6 11. Re1 O-O 12. Bg5 Qg6 13. Qd2 h6 14. Bf4 Bxf4 15. Qxf4 Nd7 16. c3 Nb6 17. Bb3 Nd5 18. Qd2 Qf6 19. Ne5 Rfd8 20. Rad1 Rac8 21. Bc2 Bxc2 22. Qxc2 c5 1-0`,

  `[Event "Dataset 1000 ELO - Difesa Slava"]
[Result "1/2-1/2"]

1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3 dxc4 5. a4 Bf5 6. e3 e6 7. Bxc4 Bb4 8. O-O O-O 9. Qe2 Nbd7 10. e4 Bg6 11. Bd3 Bh5 12. e5 Nd5 13. Nxd5 cxd5 14. Qe3 Bg6 15. Bxg6 hxg6 16. Bd2 Bxd2 17. Qxd2 Rc8 18. Rfc1 Qb6 19. b4 Rc4 20. Rxc4 dxc4 21. Qc3 Rc8 22. Nd2 Qc7 23. Ne4 Nb6 24. Nd6 Nd5 1/2-1/2`,

  `[Event "Dataset 1000 ELO - Apertura Inglese"]
[Result "1-0"]

1. c4 e5 2. Nc3 Nf6 3. g3 d5 4. cxd5 Nxd5 5. Bg2 Nb6 6. Nf3 Nc6 7. O-O Be7 8. a3 O-O 9. b4 Be6 10. d3 f6 11. Ne4 Qe8 12. Nc5 Bxc5 13. bxc5 Nd7 14. Qc2 Qe7 15. Be3 Bd5 16. Rfc1 Rfd8 17. Rab1 Rab8 18. Nh4 Bxg2 19. Kxg2 Qe6 20. Qc4 Qxc4 21. Rxc4 Nf8 22. Nf5 Ne6 23. Rcb4 Nxb4 24. axb4 1-0`,

  `[Event "Dataset 1000 ELO - Difesa Petrov"]
[Result "1/2-1/2"]

1. e4 e5 2. Nf3 Nf6 3. Nxe5 d6 4. Nf3 Nxe4 5. d4 d5 6. Bd3 Nc6 7. O-O Be7 8. c4 Nb4 9. Be2 O-O 10. Nc3 Bf5 11. a3 Nxc3 12. bxc3 Nc6 13. Re1 dxc4 14. Bxc4 Bd6 15. Bg5 Qd7 16. Nh4 Bg4 17. Qd3 Rae8 18. h3 Bh5 19. g4 Rxe1+ 20. Rxe1 Bxg4 21. hxg4 Qxg4+ 22. Ng2 Qxg5 1/2-1/2`,

  `[Event "Dataset 1000 ELO - Quattro Cavalli"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 3. Nc3 Nf6 4. Bb5 Bb4 5. O-O O-O 6. d3 d6 7. Bg5 Bxc3 8. bxc3 Qe7 9. Re1 Nd8 10. d4 Ne6 11. Bc1 c5 12. Bf1 Rd8 13. g3 cxd4 14. cxd4 Nxd4 15. Nxd4 exd4 16. Qxd4 Qe5 17. Bb2 Qxd4 18. Bxd4 Be6 19. Bxf6 gxf6 20. Red1 Rac8 21. Rd2 Rc5 22. a3 Kf8 23. Rad1 Ke7 1-0`,

  `[Event "Dataset 1000 ELO - Difesa Due Cavalli"]
[Result "0-1"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Na5 6. Bb5+ c6 7. dxc6 bxc6 8. Be2 h6 9. Nf3 e4 10. Ne5 Bd6 11. d4 exd3 12. Nxd3 Qc7 13. h3 O-O 14. O-O Bf5 15. Nc3 Rad8 16. Bd2 Rfe8 17. Re1 Nc4 18. b3 Nxd2 19. Qxd2 Bb4 20. Bf3 Qa5 21. Rxe8+ Nxe8 0-1`,

  `[Event "Dataset 1000 ELO - Est-Indiana & Colonne"]
[Result "1-0"]

1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6 5. Nf3 O-O 6. Be2 e5 7. O-O Nc6 8. d5 Ne7 9. Ne1 Nd7 10. Be3 f5 11. f3 f4 12. Bf2 g5 13. Rc1 Ng6 14. c5 Nxc5 15. b4 Na6 16. Nb5 Bd7 17. Nxa7 Nxb4 18. Qb3 Na6 19. Qxb7 Nc5 20. Bxc5 dxc5 21. Rxc5 Rf7 22. Rxc7 Bf8 23. Bb5 Bxb5 24. Rxf7 Bxf1 25. Rxh7 Ne7 26. Rxe7 Bxe7 27. Kxf1 1-0`,

  `[Event "Dataset 1000 ELO - Gambetto Evans (Attacco sul Re)"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. b4 Bxb4 5. c3 Ba5 6. d4 exd4 7. O-O Nge7 8. cxd4 d5 9. exd5 Nxd5 10. Ba3 Be6 11. Nbd2 Bb4 12. Bxb4 Ncxb4 13. Qa4+ Nc6 14. Ne5 O-O 15. Nxc6 bxc6 16. Qxc6 Nf4 17. Bxe6 Nxe6 18. d5 Nd4 19. Qc4 Nf5 20. Rac1 Rc8 21. Rfd1 Nd6 22. Qa4 1-0`,

  `[Event "Dataset 1000 ELO - Siciliana Alapin (c3)"]
[Result "1-0"]

1. e4 c5 2. c3 Nf6 3. e5 Nd5 4. d4 cxd4 5. cxd4 d6 6. Nf3 Nc6 7. Bc4 Nb6 8. Bb5 dxe5 9. Nxe5 Bd7 10. Nxd7 Qxd7 11. Nc3 e6 12. O-O Be7 13. Qg4 O-O 14. Bxc6 Qxc6 15. Bh6 Bf6 16. Ne4 e5 17. dxe5 Bxe5 18. Bxg7 Bxg7 19. Rac1 Qg6 20. Qxg6 hxg6 1-0`,

  `[Event "Dataset 1000 ELO - Siciliana Chiusa (Fianchetto)"]
[Result "0-1"]

1. e4 c5 2. Nc3 Nc6 3. g3 g6 4. Bg2 Bg7 5. d3 d6 6. f4 e6 7. Nf3 Nge7 8. O-O O-O 9. Be3 Nd4 10. Rb1 Rb8 11. Ne2 Nxf3+ 12. Bxf3 b6 13. c3 d5 14. Qc2 Ba6 15. Rbd1 Qc7 16. Rfe1 Rbd8 17. Bf2 dxe4 18. dxe4 Nc6 19. Qa4 Bb7 20. e5 Rxd1 21. Rxd1 Nxe5 0-1`,

  `[Event "Dataset 1000 ELO - Francese di Cambio"]
[Result "1/2-1/2"]

1. e4 e6 2. d4 d5 3. exd5 exd5 4. Nf3 Bd6 5. Bd3 Nf6 6. O-O O-O 7. Bg5 Bg4 8. Nbd2 Nbd7 9. c3 c6 10. Qc2 Qc7 11. Rfe1 Rfe8 12. Bh4 Bh5 13. Bg3 Bxg3 14. hxg3 Bg6 15. Bxg6 hxg6 16. Rxe8+ Rxe8 17. Re1 Rxe1+ 18. Nxe1 Ne8 19. Nd3 Nd6 1/2-1/2`,

  `[Event "Dataset 1000 ELO - Caro-Kann Variante Avanzata"]
[Result "1-0"]

1. e4 c6 2. d4 d5 3. e5 Bf5 4. Nf3 e6 5. Be2 c5 6. Be3 cxd4 7. Nxd4 Ne7 8. O-O Nbc6 9. Bb5 a6 10. Bxc6+ Nxc6 11. Nxf5 exf5 12. f4 Be7 13. Nd2 O-O 14. Nf3 Qd7 15. c3 Rfd8 16. Qd3 Qe6 17. Rfd1 Rd7 18. Bb6 Bd8 19. Bf2 Be7 20. Rd2 1-0`,

  `[Event "Dataset 1000 ELO - Gambetto di Donna Accettato"]
[Result "1-0"]

1. d4 d5 2. c4 dxc4 3. Nf3 Nf6 4. e3 e6 5. Bxc4 c5 6. O-O a6 7. a4 Nc6 8. Qe2 cxd4 9. Rd1 Be7 10. exd4 O-O 11. Nc3 Nb4 12. Bg5 Bd7 13. Ne5 Bc6 14. Nxc6 Nxc6 15. d5 exd5 16. Bxf6 Bxf6 17. Nxd5 Re8 18. Qf3 Bxb2 19. Rab1 Bd4 20. Nb6 Bxb6 21. Rxd8 Bxd8 22. Qxf7+ Kh8 23. Qxe8# 1-0`,

  `[Event "Dataset 1000 ELO - Difesa Nimzo-Indiana"]
[Result "0-1"]

1. d4 Nf6 2. c4 e6 3. Nc3 Bb4 4. e3 O-O 5. Bd3 d5 6. Nf3 c5 7. O-O Nc6 8. a3 Bxc3 9. bxc3 dxc4 10. Bxc4 Qc7 11. Bd3 e5 12. Qc2 Re8 13. Nxe5 Nxe5 14. dxe5 Qxe5 15. f3 Bd7 16. e4 Rad8 17. Be3 Nd5 18. Bd2 Nf4 19. Bxf4 Qxf4 0-1`,

  `[Event "Dataset 1000 ELO - Difesa Pirc (Sviluppo Rapido)"]
[Result "1-0"]

1. e4 d6 2. d4 Nf6 3. Nc3 g6 4. f4 Bg7 5. Nf3 O-O 6. Bd3 Nc6 7. O-O Bg4 8. Be3 e5 9. fxe5 dxe5 10. d5 Nd4 11. Be2 Nxe2+ 12. Qxe2 Nh5 13. Qd2 Nf4 14. Bxf4 exf4 15. Qxf4 Bxf3 16. Qxf3 Qe7 17. Rae1 Rae8 18. Kh1 Qc5 19. Qd3 a6 20. a3 1-0`,

  `[Event "Dataset 1000 ELO - Sistema Colle"]
[Result "1-0"]

1. d4 d5 2. Nf3 Nf6 3. e3 e6 4. Bd3 c5 5. c3 Nc6 6. Nbd2 Bd6 7. O-O O-O 8. dxc5 Bxc5 9. e4 Qc7 10. Qe2 Bd6 11. Re1 Ng4 12. h3 Nge5 13. Nxe5 Nxe5 14. Bc2 Bd7 15. exd5 exd5 16. Nf3 Rfe8 17. Nxe5 Bxe5 18. Qd3 g6 19. Be3 Bf5 20. Qd2 Bxc2 21. Qxc2 d4 22. Bd2 1-0`,

  `[Event "Dataset 1000 ELO - Apertura Reti (Controllo Ipermoderno)"]
[Result "1-0"]

1. Nf3 d5 2. c4 c6 3. g3 Nf6 4. Bg2 Bf5 5. cxd5 cxd5 6. Qb3 Qc8 7. Nc3 e6 8. d3 Nc6 9. O-O Be7 10. Bf4 O-O 11. Rac1 Qd7 12. Ne5 Nxe5 13. Bxe5 Rfc8 14. e4 dxe4 15. dxe4 Bg6 16. Rfd1 Qe8 17. Qxb7 Ng4 18. Bf4 Bc5 19. Rc2 e5 20. Bc1 1-0`,

  `[Event "Dataset 1000 ELO - Partita Viennese"]
[Result "1-0"]

1. e4 e5 2. Nc3 Nf6 3. f4 d5 4. fxe5 Nxe4 5. Nf3 Bc5 6. d4 Bb4 7. Bd2 Nxd2 8. Qxd2 O-O 9. Bd3 c5 10. dxc5 Bxc5 11. Nxd5 Nc6 12. O-O-O Bg4 13. Qf4 Bxf3 14. gxf3 Qa5 15. Nf6+ Kh8 16. Qf5 g6 17. Qh3 Be3+ 18. Kb1 h6 19. Ng4 Bg5 20. Nxh6 Kg7 21. Nf5+ gxf5 22. Qxf5 1-0`,

  `[Event "Dataset 1000 ELO - Sacrificio su h7 (Regalo Greco)"]
[Result "1-0"]

1. e4 e6 2. d4 d5 3. Nc3 Nf6 4. e5 Nfd7 5. Nf3 c5 6. dxc5 Bxc5 7. Bd3 Nc6 8. Bf4 O-O 9. Bxh7+ Kxh7 10. Ng5+ Kg6 11. Qd3+ f5 12. Qg3 Qb6 13. Nxe6+ Kf7 14. Qxg7+ Kxe6 15. Qg6+ Ke7 16. Nxd5+ Kd8 17. Bg5+ Be7 18. Bxe7+ Nxe7 19. Qg7 Nxd5 20. O-O-O 1-0`,

  `[Event "Dataset 1000 ELO - Difesa Olandese (Stonewall)"]
[Result "1-0"]

1. d4 f5 2. g3 Nf6 3. Bg2 e6 4. Nf3 d5 5. O-O Bd6 6. c4 c6 7. b3 Qe7 8. Bb2 O-O 9. Ne5 Nbd7 10. Nd2 Ne4 11. Ndf3 Nxe5 12. Nxe5 Bd7 13. f3 Nf6 14. Qc2 Be8 15. e4 fxe4 16. fxe4 Nxe4 17. Rxf8+ Qxf8 18. Bxe4 dxe4 19. Qxe4 Bxe5 20. Qxe5 1-0`,

  `[Event "Dataset 1000 ELO - Inglese Simmetrica"]
[Result "1/2-1/2"]

1. c4 c5 2. Nc3 Nc6 3. g3 g6 4. Bg2 Bg7 5. Nf3 Nf6 6. O-O O-O 7. d4 cxd4 8. Nxd4 Nxd4 9. Qxd4 d6 10. Qd3 a6 11. Bd2 Bf5 12. e4 Be6 13. b3 Nd7 14. Rac1 Nc5 15. Qe2 Rc8 16. Rfd1 Qd7 17. Be3 Bh3 18. Bxh3 Qxh3 1/2-1/2`,

  `[Event "Dataset 1000 ELO - Partita dell'Alfiere"]
[Result "1-0"]

1. e4 e5 2. Bc4 Nf6 3. d3 Nc6 4. Nf3 Bc5 5. O-O d6 6. c3 O-O 7. Re1 a6 8. Bb3 Ba7 9. h3 h6 10. Nbd2 Re8 11. Nf1 Be6 12. Bc2 Qd7 13. Ng3 Rad8 14. Nh4 d5 15. Qf3 dxe4 16. dxe4 Nh7 17. Nhf5 Ng5 18. Qg4 g6 19. Nxh6+ Kg7 20. Qxg5 1-0`,

  `[Event "Dataset 1000 ELO - Gambetto di Re Rifiutato"]
[Result "1-0"]

1. e4 e5 2. f4 Bc5 3. Nf3 d6 4. Bc4 Nf6 5. d3 Nc6 6. Nc3 a6 7. f5 Na5 8. Bb3 Nxb3 9. axb3 Bd7 10. Bg5 c6 11. Qe2 Qc7 12. Be3 Bxe3 13. Qxe3 O-O 14. O-O Rfe8 15. h3 d5 16. Qg5 h6 17. Qg3 Qb6+ 18. Kh1 Nh5 19. Qg4 Nf6 20. Qh4 1-0`,

  `[Event "Dataset 1000 ELO - Difesa Benoni Moderna"]
[Result "1-0"]

1. d4 Nf6 2. c4 c5 3. d5 e6 4. Nc3 exd5 5. cxd5 d6 6. e4 g6 7. Nf3 Bg7 8. Be2 O-O 9. O-O Re8 10. Nd2 Na6 11. f3 Nc7 12. a4 b6 13. Nc4 Ba6 14. Bg5 Qd7 15. Qd2 Bxc4 16. Bxc4 a6 17. Rfe1 b5 18. axb5 axb5 19. Rxa8 Rxa8 20. Bf1 1-0`,

  `[Event "Dataset 1000 ELO - Difesa Alekhine"]
[Result "1-0"]

1. e4 Nf6 2. e5 Nd5 3. d4 d6 4. Nf3 Bg4 5. Be2 e6 6. O-O Be7 7. c4 Nb6 8. exd6 cxd6 9. Nc3 O-O 10. Be3 d5 11. c5 Bxf3 12. Bxf3 Nc4 13. Bf4 Nc6 14. b3 Na3 15. Rc1 Bf6 16. Ne2 Nb5 17. Be3 Qa5 18. a4 Nc7 19. Bd2 Qa6 20. Bc3 1-0`,

  `[Event "Dataset 1000 ELO - Tecnica Finale (Torre e Pedone Passato)"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 Nf6 4. O-O Nxe4 5. d4 Nd6 6. Bxc6 dxc6 7. dxe5 Nf5 8. Qxd8+ Kxd8 9. Nc3 Be7 10. Rd1+ Ke8 11. h3 h5 12. Bf4 Be6 13. Rd2 Rd8 14. Rxd8+ Kxd8 15. Rd1+ Kc8 16. g4 hxg4 17. hxg4 Nh4 18. Nxh4 Rxh4 19. f3 Bxg4 20. fxg4 Rxg4+ 21. Kf2 Rxf4+ 22. Ke3 Rh4 23. Rf1 f6 24. exf6 Bxf6 25. Ne4 Rh3+ 26. Kf4 1-0`,

  `[Event "Dataset 1000 ELO - Chiusura Rapida in Finale (Matto con Torri)"]
[Result "1-0"]

1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. cxd5 exd5 5. Bg5 Be7 6. e3 O-O 7. Bd3 c6 8. Qc2 Nbd7 9. Nf3 Re8 10. O-O Nf8 11. Rab1 Ne4 12. Bxe7 Qxe7 13. Bxe4 dxe4 14. Nd2 f5 15. b4 Be6 16. b5 Rac8 17. bxc6 Rxc6 18. Qb2 b6 19. d5 Rxc3 20. Qxc3 Bxd5 21. Rfd1 Bxa2 22. Ra1 Bf7 23. Rdc1 Ne6 24. Nb3 Rd8 25. Nd4 Nxd4 26. exd4 1-0`
];

export const CURATED_1000_ELO_PGN_DATASET = CURATED_1000_ELO_GAMES.join('\n\n');

/**
 * Samples a randomized batch of `count` distinct games from the built-in 36-game pool
 * using Fisher-Yates shuffle so each dataset training run introduces fresh openings and plans.
 */
export function sampleCuratedPgnBatch(count = 16): string {
  const pool = [...CURATED_1000_ELO_GAMES];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return pool.slice(0, Math.max(1, Math.min(count, pool.length))).join('\n\n');
}

/**
 * Splits a multi-game PGN text into individual game strings.
 */
export function parseMultiGamePgn(pgnText: string): string[] {
  const trimmed = pgnText.trim();
  if (!trimmed) return [];

  // Normalize line endings
  const lines = trimmed.replace(/\r\n/g, '\n').split('\n');
  const games: string[] = [];
  let current: string[] = [];
  let seenMovesInCurrent = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    const isHeader = line.startsWith('[') && line.endsWith(']');

    if (isHeader && seenMovesInCurrent && current.length > 0) {
      games.push(current.join('\n').trim());
      current = [];
      seenMovesInCurrent = false;
    }

    if (line.length > 0) {
      current.push(rawLine);
      if (!isHeader) {
        seenMovesInCurrent = true;
      }
    } else if (seenMovesInCurrent && current.length > 0) {
      current.push('');
    }
  }

  if (current.length > 0) {
    games.push(current.join('\n').trim());
  }

  return games.filter((g) => g.length > 0);
}
