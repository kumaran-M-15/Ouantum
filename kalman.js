/**
 * OUANTUM NDT Digital Twin - Kalman Fusion Engine
 * Implements Formulas 1 to 11 for structural health monitoring.
 */

// --- Matrix Math Helpers for 3x3 and 3x1 systems ---
const Matrix = {
  // Transpose of a matrix
  transpose(A) {
    const rows = A.length;
    const cols = A[0].length;
    let T = Array(cols).fill(0).map(() => Array(rows).fill(0));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        T[c][r] = A[r][c];
      }
    }
    return T;
  },

  // Matrix Addition (A + B)
  add(A, B) {
    return A.map((row, r) => row.map((val, c) => val + B[r][c]));
  },

  // Matrix Subtraction (A - B)
  subtract(A, B) {
    return A.map((row, r) => row.map((val, c) => val - B[r][c]));
  },

  // Matrix Multiplication (A * B)
  multiply(A, B) {
    const rowsA = A.length;
    const colsA = A[0].length;
    const rowsB = B.length;
    const colsB = B[0].length;
    if (colsA !== rowsB) {
      throw new Error(`Matrix multiplication dimension mismatch: ${colsA} !== ${rowsB}`);
    }
    let C = Array(rowsA).fill(0).map(() => Array(colsB).fill(0));
    for (let r = 0; r < rowsA; r++) {
      for (let c = 0; c < colsB; c++) {
        let sum = 0;
        for (let k = 0; k < colsA; k++) {
          sum += A[r][k] * B[k][c];
        }
        C[r][c] = sum;
      }
    }
    return C;
  },

  // Identity matrix of size n
  identity(n) {
    return Array(n).fill(0).map((_, i) => Array(n).fill(0).map((_, j) => (i === j ? 1 : 0)));
  },

  // Invert a 1x1 or 2x2 or 3x3 matrix
  invert(A) {
    const n = A.length;
    if (n === 1) {
      if (A[0][0] === 0) throw new Error("Matrix is singular (1x1)");
      return [[1 / A[0][0]]];
    }
    if (n === 2) {
      const a = A[0][0], b = A[0][1];
      const c = A[1][0], d = A[1][1];
      const det = a * d - b * c;
      if (det === 0) throw new Error("Matrix is singular (2x2)");
      const invDet = 1 / det;
      return [
        [d * invDet, -b * invDet],
        [-c * invDet, a * invDet]
      ];
    }
    if (n === 3) {
      const a = A[0][0], b = A[0][1], c = A[0][2];
      const d = A[1][0], e = A[1][1], f = A[1][2];
      const g = A[2][0], h = A[2][1], i = A[2][2];
      const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
      if (det === 0) throw new Error("Matrix is singular (3x3)");
      const invDet = 1 / det;
      return [
        [
          (e * i - f * h) * invDet,
          (c * h - b * i) * invDet,
          (b * f - c * e) * invDet
        ],
        [
          (f * g - d * i) * invDet,
          (a * i - c * g) * invDet,
          (c * d - a * f) * invDet
        ],
        [
          (d * h - e * g) * invDet,
          (b * g - a * h) * invDet,
          (a * e - b * d) * invDet
        ]
      ];
    }
    throw new Error("Unsupported matrix dimension for inversion: " + n);
  }
};

class KalmanFusionEngine {
  constructor(zoneId, designFck = 35.0) {
    this.zoneId = zoneId;
    this.designFck = designFck;

    // --- State Vector x (Formula 7) ---
    // x = [ f_ck, CSI, c_dot ]^T
    // Initial guess: design strength, 0.0 defect, 0.0 degradation velocity
    this.x = [
      [designFck],
      [0.0],
      [0.0]
    ];

    // --- Error Covariance P ---
    // High initial uncertainty for strength, low for CSI and c_dot
    this.P = [
      [25.0, 0.0, 0.0],
      [0.0, 0.04, 0.0],
      [0.0, 0.0, 0.0001]
    ];

    // --- Process Noise Covariance Q ---
    this.Q = [
      [0.01, 0.0, 0.0],
      [0.0, 0.00002, 0.0],
      [0.0, 0.0, 0.000002]
    ];

    // Historical record of the state for charting
    this.history = [];
    this.recordHistory(0, 0.0);
  }

  recordHistory(timestamp, shi) {
    this.history.push({
      timestamp: timestamp,
      fck: this.x[0][0],
      CSI: this.x[1][0],
      c_dot: this.x[2][0],
      SHI: shi
    });
  }

  // --- Formula 1: Rebound Hammer Orientation Correction ---
  static getAngleCorrection(Rm, theta) {
    // theta is in degrees. 0 is horizontal, 90 is vertically up, -90 is vertically down
    // Standard IS-13311-Part-2 / ASTM C805 correction approximation:
    const rad = (theta * Math.PI) / 180;
    if (theta === 0) return 0;
    
    // Upward correction is positive (reading is lower due to gravity acting against hammer)
    // Downward correction is negative (reading is higher due to gravity acting with hammer)
    // Scale correction with rebound number Rm
    const scale = Rm > 40 ? 0.08 : Rm > 30 ? 0.10 : 0.12;
    if (theta > 0) {
      return scale * 35 * Math.sin(rad); // e.g., +3.0 at theta=90
    } else {
      return scale * 38 * Math.sin(rad); // e.g., -3.8 at theta=-90
    }
  }

  // --- Formula 2: Compressive Strength Estimation ---
  static estimateStrength(Rc, a = 0.0012, b = 2.3) {
    // f_ck = a * Rc^b (where Rc is corrected rebound number)
    const fck = a * Math.pow(Rc, b);
    return Math.max(5.0, Math.min(80.0, fck)); // clamp to realistic limits (5 to 80 MPa)
  }

  // --- Formula 3: Measurement Uncertainty ---
  static getRHUncertainty(fck, k = 0.15) {
    // sigma_RH = k * f_ck
    return k * fck;
  }

  // --- Formula 5: Ground Sample Distance ---
  static calculateGSD(Sw, H, f, Iw) {
    // GSD = (Sw * H) / (f * Iw)
    // Sw = sensor width (mm), H = distance (mm), f = focal length (mm), Iw = image width (pixels)
    return (Sw * H) / (f * Iw); // mm per pixel
  }

  // --- Formula 4: Crack Severity Index (CSI) ---
  static calculateCSI(L, W, D_conf, w1 = 0.3, w2 = 0.5, w3 = 0.2, L_ref = 500, W_ref = 0.3) {
    // CSI = w1*(L/L_ref) + w2*(W/W_ref) + w3*D_conf
    const termL = Math.min(1.0, L / L_ref);
    const termW = Math.min(1.0, W / W_ref);
    const CSI = w1 * termL + w2 * termW + w3 * D_conf;
    return Math.max(0.0, Math.min(1.0, CSI));
  }

  // --- Formula 8: Prediction Step (Time Update) ---
  predict(dt = 1.0) {
    // State transition matrix F
    // x_t = [ f_ck_t-1 - 0.05 * c_dot * dt ]
    //       [ CSI_t-1 + c_dot * dt ]
    //       [ c_dot_t-1 ]
    // This connects degradation velocity directly to strength decay and crack growth!
    const F = [
      [1.0, 0.0, -0.05 * dt],
      [0.0, 1.0, dt],
      [0.0, 0.0, 1.0]
    ];

    // Predict State: x_pred = F * x
    this.x = Matrix.multiply(F, this.x);
    // Clamp state bounds
    this.x[0][0] = Math.max(5.0, Math.min(80.0, this.x[0][0]));
    this.x[1][0] = Math.max(0.0, Math.min(1.0, this.x[1][0]));

    // Predict Covariance: P_pred = F * P * F^T + Q
    const FT = Matrix.transpose(F);
    const FP = Matrix.multiply(F, this.P);
    const FPF = Matrix.multiply(FP, FT);
    this.P = Matrix.add(FPF, this.Q);
  }

  // --- Formula 9: Measurement Update (Correction Step) ---
  correct(measurementType, data, config = {}) {
    let z, H, R;

    if (measurementType === 'RH') {
      // RH measures only strength f_ck
      const Rc = data.Rm + KalmanFusionEngine.getAngleCorrection(data.Rm, data.theta);
      const fck_est = KalmanFusionEngine.estimateStrength(Rc, config.a, config.b);
      const sigma = KalmanFusionEngine.getRHUncertainty(fck_est, config.k);

      z = [[fck_est]];
      H = [[1.0, 0.0, 0.0]];
      R = [[sigma * sigma]];
    } 
    else if (measurementType === 'CV') {
      // CV measures only defect severity (CSI)
      // data: L (mm), W (mm), confidence (0-1)
      const csi_est = KalmanFusionEngine.calculateCSI(
        data.L, data.W, data.confidence, 
        config.w1, config.w2, config.w3, 
        config.L_ref, config.W_ref
      );
      // Measurement uncertainty is inversely proportional to CV confidence
      const csi_sigma = 0.05 * (2.0 - data.confidence); 

      z = [[csi_est]];
      H = [[0.0, 1.0, 0.0]];
      R = [[csi_sigma * csi_sigma]];
    } 
    else if (measurementType === 'JOINT') {
      // Joint measures both f_ck and CSI
      const Rc = data.Rm + KalmanFusionEngine.getAngleCorrection(data.Rm, data.theta);
      const fck_est = KalmanFusionEngine.estimateStrength(Rc, config.a, config.b);
      const sigma = KalmanFusionEngine.getRHUncertainty(fck_est, config.k);

      const csi_est = KalmanFusionEngine.calculateCSI(
        data.L, data.W, data.confidence, 
        config.w1, config.w2, config.w3, 
        config.L_ref, config.W_ref
      );
      const csi_sigma = 0.05 * (2.0 - data.confidence);

      z = [
        [fck_est],
        [csi_est]
      ];
      H = [
        [1.0, 0.0, 0.0],
        [0.0, 1.0, 0.0]
      ];
      R = [
        [sigma * sigma, 0.0],
        [0.0, csi_sigma * csi_sigma]
      ];
    } 
    else {
      return;
    }

    // Kalman Gain: K = P * H^T * (H * P * H^T + R)^-1
    const HT = Matrix.transpose(H);
    const PH = Matrix.multiply(this.P, HT);
    const HPH = Matrix.multiply(H, PH);
    const HPH_R = Matrix.add(HPH, R);
    
    let HPH_R_inv;
    try {
      HPH_R_inv = Matrix.invert(HPH_R);
    } catch (e) {
      console.warn("Matrix inversion failed (singular matrix). Skipping correction.");
      return;
    }

    const K = Matrix.multiply(PH, HPH_R_inv);

    // Update state vector: x = x + K * (z - H * x)
    const Hx = Matrix.multiply(H, this.x);
    const residual = Matrix.subtract(z, Hx);
    const K_residual = Matrix.multiply(K, residual);
    this.x = Matrix.add(this.x, K_residual);

    // Clamp updated state elements
    this.x[0][0] = Math.max(5.0, Math.min(80.0, this.x[0][0]));
    this.x[1][0] = Math.max(0.0, Math.min(1.0, this.x[1][0]));
    // degradation velocity clamp (-0.1 to 0.1)
    this.x[2][0] = Math.max(-0.1, Math.min(0.1, this.x[2][0]));

    // Update error covariance: P = (I - K * H) * P
    const I = Matrix.identity(3);
    const KH = Matrix.multiply(K, H);
    const I_KH = Matrix.subtract(I, KH);
    this.P = Matrix.multiply(I_KH, this.P);
  }

  // --- Formula 10: Structural Health Index (SHI) ---
  getSHI(alpha = 0.5, beta = 0.3, gamma = 0.2, corrosionStaining = 0.0) {
    const fck = this.x[0][0];
    const CSI = this.x[1][0];
    // Formula 10: SHI_i = 100 * [ alpha*(f_ck/f_ck_design) + beta*(1 - CSI) + gamma*(1 - rho) ]
    const termStrength = Math.min(1.2, fck / this.designFck); // Cap strength contributions to 120% of design
    const termDefects = 1.0 - CSI;
    const termCorrosion = 1.0 - corrosionStaining;

    const SHI = 100 * (alpha * termStrength + beta * termDefects + gamma * termCorrosion);
    return Math.max(0.0, Math.min(100.0, SHI));
  }

  // --- Formula 11: Twin Fidelity Metric (TFM) ---
  static calculateTFM(twinStates, groundTruth) {
    // twinStates is array of estimated SHI or f_ck
    // groundTruth is array of actual values (e.g. from cores)
    // naiveBaseline is the design values
    if (twinStates.length === 0 || twinStates.length !== groundTruth.length) {
      return 0.0;
    }

    let sumSqTwin = 0;
    let sumSqNaive = 0;
    const designVal = 35.0; // target reference baseline strength

    for (let i = 0; i < twinStates.length; i++) {
      const diffTwin = twinStates[i] - groundTruth[i];
      const diffNaive = designVal - groundTruth[i];
      sumSqTwin += diffTwin * diffTwin;
      sumSqNaive += diffNaive * diffNaive;
    }

    const rmseTwin = Math.sqrt(sumSqTwin / twinStates.length);
    const rmseNaive = Math.sqrt(sumSqNaive / twinStates.length);

    if (rmseNaive === 0) return 1.0;
    // Formula 11: TFM = 1 - (RMSE(twin, gt) / RMSE(naive, gt))
    const TFM = 1.0 - (rmseTwin / rmseNaive);
    return TFM; // ranges up to 1.0. TFM > 0 means outperforming design-value baseline.
  }
}

// Export for ES Modules usage in browsers
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { KalmanFusionEngine, Matrix };
} else {
  window.KalmanFusionEngine = KalmanFusionEngine;
  window.Matrix = Matrix;
}
